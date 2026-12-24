import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const p = (s: string) => fileURLToPath(new URL(s, import.meta.url));
const alias = [{ find: /^@easyswift\/(shared|database)\/(.*)$/, replacement: `${p("./packages")}/$1/src/$2` }];

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" } },
      {
        resolve: { alias },
        plugins: [cloudflareTest(async () => ({
          main: "./apps/worker/src/index.ts",
          wrangler: { configPath: "./wrangler.jsonc" },
          miniflare: {
            // synthetic values: they exist only in this test runtime
            bindings: { APP_ENV: "test", WHATSAPP_ADAPTER: "dev", WHATSAPP_APP_SECRET: "test-app-secret", WHATSAPP_VERIFY_TOKEN: "test-verify", WHATSAPP_PHONE_NUMBER_ID: "100", CREDENTIALS_KEY: "dGVzdC1vbmx5LWtleS10ZXN0LW9ubHkta2V5LTEyMzQ=", BOOTSTRAP_TOKEN: "test-bootstrap-token-0123456789", TEST_MIGRATIONS: await readD1Migrations(p("./migrations")) },
            d1Databases: { DB: "test-db", RESTORE_DB: "test-restore-db" },
          },
        }))],
        test: { name: "integration", include: ["tests/integration/**/*.test.ts"], setupFiles: ["./tests/integration/setup.ts"], testTimeout: 30_000, hookTimeout: 60_000 },
      },
    ],
  },
});
