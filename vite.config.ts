import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const p = (s: string) => fileURLToPath(new URL(s, import.meta.url));
export default defineConfig({
  root: "apps/web",
  plugins: [react(), tailwind()],
  resolve: { alias: [{ find: /^@easyswift\/shared\/(.*)$/, replacement: `${p("./packages/shared/src")}/$1` }, { find: "@", replacement: p("./apps/web/src") }] },
  worker: { format: "es" },
  build: { outDir: p("./dist/web"), emptyOutDir: true, chunkSizeWarningLimit: 1100, rolldownOptions: { output: { codeSplitting: { groups: [{ name: "react", test: /node_modules[\\/](react|react-dom|react-router|scheduler|@tanstack)[\\/]/ }, { name: "charts", test: /node_modules[\\/](recharts|d3-|victory)/ }] } } } },
  server: { port: 5173, proxy: { "/api": { target: "http://localhost:8787", headers: { origin: "http://localhost:8787" } } } },
});
