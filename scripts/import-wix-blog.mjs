#!/usr/bin/env node
/**
 * Turn the old Wix blog's RSS feed into SQL for the `blog_posts` table, plus the
 * redirect lines that keep each article's search ranking.
 *
 *   node scripts/import-wix-blog.mjs blog-feed.xml > blog.sql
 *
 * The report (what to check, which pictures to re-upload) goes to stderr, so it
 * shows on screen while the SQL goes to the file. Then read blog.sql and run it
 * in the Supabase SQL editor.
 *
 * ## Getting the feed
 *
 * Open `https://www.7ohyea.ca/blog-feed.xml` in a browser and save the page
 * (Ctrl/Cmd-S). Wix generates it automatically, and it carries each post's old
 * URL — the part a copy-paste of the visible text would lose, and the part the
 * redirects need.
 *
 * **The article text is only in there if the feed is set to full content.** Wix
 * defaults to summaries, and 7ohyea.ca's feed is on that default: every item
 * carries a `<description>` holding the SEO meta description, one marketing
 * sentence, and no `<content:encoded>` at all. This script refuses to import
 * those rather than publishing twenty stubs under the real articles' URLs — see
 * the check below.
 *
 * ## Flags
 *
 *   --keep-slugs    reuse Wix's own slug as the post id. Recommended when
 *                   importing everything: the old and new URLs then differ only
 *                   in /post/ vs /blog/, so a single pattern rule replaces the
 *                   whole exact redirect list and nothing can drift.
 *   --draft         import unpublished, so the posts can be reviewed in /admin
 *                   before they go live. Off by default: each post gets a
 *                   redirect pointing at it from a URL Google already has
 *                   indexed, and a redirect landing on a 404 is worse than the
 *                   404 it replaced.
 *   --taken a,b,c   slugs already in use, so an imported post can't collide with
 *                   an existing one and overwrite it. The six posts shipped in
 *                   the codebase are included automatically; add anything
 *                   written since in /admin.
 *   --start N       first sort_order to assign (default 100, which puts the
 *                   imported posts after the shipped ones).
 *
 * ## Why SQL and not a direct insert
 *
 * Same reasoning as import-reviews.mjs: the service-role key never leaves
 * Vercel, the statements can be read before they run, and the output is
 * idempotent (`on conflict (id) do update`) so a half-finished paste is safe to
 * re-run. `img` is deliberately not in the update list — re-running must not
 * blank a picture that has since been uploaded through /admin.
 */

import { readFileSync } from 'node:fs';
import { parseWixFeed, parseWixPages, convertPosts, toSql } from '../src/lib/wixImport.ts';
import { KNOWN_BLOG_CATS } from '../src/lib/blogCats.ts';

// The posts that ship in the codebase. Their ids are `/blog/<id>` URLs already,
// so an imported post must not be allowed to take one.
const SHIPPED = ['what-is-7oh', 'start-low', 'read-coa', 'kratom-sleep', 'tolerance', 'storage'];

// Hand-rolled rather than a dependency, and a plain loop rather than indexOf:
// `--taken` and `--start` consume the argument after them, so the file has to be
// found by walking the list once, not by "the first thing without a dash".
const argv = process.argv.slice(2);
const opts = { draft: false, taken: '', start: '100', keepSlugs: false, batch: '10' };
let file = '';
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--draft') opts.draft = true;
  else if (a === '--keep-slugs') opts.keepSlugs = true;
  else if (a === '--taken') opts.taken = argv[++i] ?? '';
  else if (a === '--start') opts.start = argv[++i] ?? '100';
  else if (a === '--batch') opts.batch = argv[++i] ?? '10';
  else if (a.startsWith('--')) { console.error(`Unknown flag: ${a}`); process.exit(1); }
  else if (!file) file = a;
  else { console.error(`Unexpected argument: ${a}`); process.exit(1); }
}

if (!file) {
  console.error('usage: node scripts/import-wix-blog.mjs <blog-feed.xml> [--draft] [--taken slug,slug] [--start N] > blog.sql');
  process.exit(1);
}

const raw = readFileSync(file, 'utf8');
// Two input shapes. The saved-pages file from scripts/wix-blog-fetch.js is the
// one that works for this site — the RSS feed is set to summaries and carries
// no article text — but the feed reader is kept because a feed set to full
// content is a single file with no browser step, and that is the better route
// for anyone who has one.
const wix = raw.includes('<!--POST url=') ? parseWixPages(raw) : parseWixFeed(raw);

if (!wix.length) {
  console.error(`Nothing to import from ${file} — no <item> elements and no <!--POST--> blocks.`);
  console.error('');
  console.error('Expected either the saved-pages file from scripts/wix-blog-fetch.js,');
  console.error('or a blog-feed.xml whose feed is set to FULL CONTENT (summaries have no bodies).');
  process.exit(1);
}

const imported = convertPosts(wix, {
  taken: [...SHIPPED, ...opts.taken.split(',').map(s => s.trim()).filter(Boolean)],
  known: KNOWN_BLOG_CATS,
  startOrder: Number(opts.start),
  published: !opts.draft,
  keepSlugs: opts.keepSlugs,
});

// A Wix feed does not always carry the article text. The live 7ohyea.ca feed
// carries none: every <item> has a <description>, which is the SEO meta
// description — one marketing sentence — and no <content:encoded> at all.
//
// Importing those anyway is the worst available outcome. Each stub would take a
// real article's URL and its search ranking, and a reader arriving from Google
// would get a single sentence where the article used to be. So they are refused
// rather than published, and the redirects are withheld with them: the
// /post/:slug pattern rule sends those URLs to the blog index, which is a
// listing rather than a lie.
const stubs = imported.filter(p => p.bodyIsStub);
const usable = imported.filter(p => !p.bodyIsStub);

if (!usable.length) {
  console.error(`${file} has no article text — ${stubs.length} post(s), all <description> only.`);
  console.error('');
  console.error('Wix only puts the full article in <content:encoded> when the blog feed is set');
  console.error('to full content. This feed is set to summaries, so the bodies are not in it.');
  console.error('');
  console.error('Two ways forward:');
  console.error('  1. In the Wix dashboard, switch the blog RSS feed to full content, then');
  console.error('     re-save blog-feed.xml and re-run this.');
  console.error('  2. Copy each article body by hand.');
  console.error('');
  console.error('Nothing was written. Importing one-sentence stubs under the real articles\'');
  console.error('URLs would lose the articles and their rankings at the same time.');
  process.exit(1);
}

process.stdout.write(`-- ${usable.length} post(s) imported from ${file}\n`);
process.stdout.write('-- Generated by scripts/import-wix-blog.mjs. Safe to re-run.\n\n');
process.stdout.write(toSql(usable.map(p => p.post), Number(opts.batch)));

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

const err = (s = '') => console.error(s);

err(`Parsed ${imported.length} post(s); ${usable.length} with article text.`);
if (stubs.length) {
  err();
  err(`⚠ Skipped ${stubs.length} post(s) with no article text in the feed:`);
  for (const p of stubs) err(`    ${p.post.title}`);
  err('  They keep their old URLs and rankings only while the Wix site is up.');
}
err();
for (const p of usable) {
  err(`  ${p.post.id}`);
  err(`    ${p.post.title}`);
  err(`    ${p.post.cat} · ${p.post.read_time} · ${p.post.date_label || 'NO DATE'}${p.post.published ? '' : ' · draft'}`);
  if (p.warnings.length) err(`    ⚠ unwrapped: ${p.warnings.join(', ')} — check the article renders`);
  if (!p.post.date_label) err('    ⚠ unreadable pubDate — set the display date in /admin');
  if (!p.redirect) err('    ⚠ no old URL in the feed, so no redirect. Its ranking will be lost.');
}

err();
err('--- Redirects: paste into EXACT_REDIRECTS in src/lib/redirects.ts ---');
err('(without these, /post/<slug> falls through to the blog index and each');
err(' article loses its own ranking rather than passing it on)');
err();
for (const p of usable) {
  if (!p.redirect) continue;
  console.error(`  { source: '${p.redirect.source}', destination: '${p.redirect.destination}', permanent: true },`);
}

const covers = usable.filter(p => p.coverImage);
if (covers.length) {
  err();
  err('--- Cover images to re-upload ---');
  err('Left unset in the SQL on purpose: these live on Wix\'s CDN, which stops');
  err('being ours when the old site goes, and next/image only accepts Supabase');
  err('hosts. Each post falls back to a site photo until you upload the real one');
  err('in /admin → Blog → Edit → Article image. Download each URL first.');
  err();
  for (const p of covers) err(`  ${p.post.id}\n    ${p.coverImage}`);
}

const inline = usable.filter(p => p.remoteImages.length);
if (inline.length) {
  err();
  err('--- Images left inside article bodies ---');
  err('These render, but they are hotlinked from Wix and will break if that');
  err('account is closed. Re-host them or remove them from the body.');
  err();
  for (const p of inline) for (const src of p.remoteImages) err(`  ${p.post.id}\n    ${src}`);
}
