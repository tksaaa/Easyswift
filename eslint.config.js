import tseslint from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
export default tseslint.config(
  { ignores: ["dist", "node_modules", ".wrangler", "apps/web/public", "test-results", "playwright-report"] },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }], "no-console": ["error", { allow: ["warn", "error"] }], eqeqeq: ["error", "always", { null: "ignore" }] } },
  { files: ["apps/web/src/**/*.tsx"], plugins: { "react-hooks": hooks }, rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" } },
  { files: ["scripts/**", "apps/worker/src/lib.ts"], rules: { "no-console": "off" } },
);
