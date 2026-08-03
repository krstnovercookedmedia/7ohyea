import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // Warn, don't error — deliberately, so CI can gate on errors.
      //
      // React 19 added this rule and it fires 28 times across existing
      // components, mostly on idiomatic patterns that are not actually bugs:
      // mount flags (`useEffect(() => setMounted(true), [])`) and resetting
      // local state when a route param changes. Rewriting all of them to
      // satisfy the rule would mean refactoring working UI for no behavioural
      // gain, so it stays visible as a warning and is tracked as cleanup in
      // CLAUDE.md instead. Everything else stays an error, which means a NEW
      // class of lint failure fails the build rather than joining the noise.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
]);

export default eslintConfig;
