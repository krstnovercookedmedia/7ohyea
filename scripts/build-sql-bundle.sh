#!/usr/bin/env bash
# Rebuilds supabase/bundle.sql — schema.sql plus every migration in filename
# order, as one paste for a fresh Supabase project's SQL editor.
#
# Run this after adding a migration, or the bundle silently ships a schema
# that's missing it. That is exactly the bug this script exists to prevent:
# the count was hand-written as 29 once while there were 32 files, which
# would have skipped 2026_08_order_cancel.sql and left the shipping code
# writing to a label_txn column that didn't exist.
set -euo pipefail
cd "$(dirname "$0")/.."
total=$(ls supabase/migrations/*.sql | wc -l | tr -d ' ')
echo "rebuilding bundle from schema.sql + $total migrations"
# The header is kept in the file itself; this only refreshes the body counts.
python3 - "$total" <<'PY'
import sys, pathlib, re
total = sys.argv[1]
root = pathlib.Path('.')
parts = []
hdr = root / 'supabase/bundle.header.sql'
if hdr.exists():
    parts.append(hdr.read_text())
parts += ['-- ###########################################################',
          '-- ## BASE SCHEMA — supabase/schema.sql',
          '-- ###########################################################', '',
          (root / 'supabase/schema.sql').read_text()]
for i, f in enumerate(sorted((root / 'supabase/migrations').glob('*.sql')), 1):
    parts += ['', '-- ###########################################################',
              f'-- ## MIGRATION {i:02d}/{total} — {f.name}',
              '-- ###########################################################', '',
              f.read_text()]
out = '\n'.join(parts)
(root / 'supabase/bundle.sql').write_text(out)
print(f'wrote supabase/bundle.sql — {len(out)} bytes')
PY
