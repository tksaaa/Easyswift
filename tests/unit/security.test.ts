import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { readXlsx } from "../../packages/shared/src/xlsx";
import { configErrors, type Env } from "../../apps/worker/src/env";
import { limitFor } from "../../apps/worker/src/limits";

const text = (f: string) => readFileSync(f, "utf8"), walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

describe("deployment settings", () => {
  const good = { APP_ENV: "production", DB: {}, MEDIA: {}, BACKUPS: {}, JOBS: {}, AI_JOBS: {}, PUBLIC_HOST: "a.test", APP_HOST: "app.a.test", TEAM_HOST: "team.a.test", API_HOST: "api.a.test", ACCESS_TEAM_DOMAIN: "x.cloudflareaccess.com", ACCESS_AUD: "aud", WHATSAPP_ADAPTER: "none" } as unknown as Env;
  it("accepts a complete production environment and refuses unsafe ones", () => {
    expect(configErrors(good)).toEqual([]);
    for (const [k, v] of [["ACCESS_AUD", ""], ["ACCESS_TEAM_DOMAIN", "evil.example"], ["WHATSAPP_ADAPTER", "dev"], ["WHATSAPP_ADAPTER", "Meta"], ["WHATSAPP_ADAPTER", "meta"], ["ROUTING_URL", "http://a.test"], ["BOOTSTRAP_TOKEN", "short"], ["CREDENTIALS_KEY", "short"], ["APP_HOST", "https://app.a.test"], ["APP_ENV", "prod"]] as const) expect(configErrors({ ...good, [k]: v } as Env), `${k}=${v}`).not.toEqual([]);
  });
  it("keeps workers.dev and preview addresses closed", () => {
    const t = text("infrastructure/wrangler.template.jsonc"); expect(t).toMatch(/"workers_dev": false/); expect(t).toMatch(/"preview_urls": false/);
    const s = text("scripts/public-config.mjs"); expect(s).toMatch(/workers_dev: false, preview_urls: false/);
  });
});

describe("build and pipeline", () => {
  it("pins every GitHub action to a full commit and grants read access only", () => {
    for (const f of walk(".github/workflows")) {
      const t = text(f), uses = [...t.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]!); expect(uses.length).toBeGreaterThan(0); for (const u of uses) expect(u, f).toMatch(/@[0-9a-f]{40}$/);
      expect(t).toMatch(/^permissions:\n {2}contents: read$/m); expect(t).not.toMatch(/pull_request_target|: write/);
      for (const run of t.matchAll(/run: (.*)$/gm)) expect(run[1], f).not.toMatch(/\$\{\{/); // no expression is pasted into a shell line
    }
  });
  it("publishes no source maps", () => {
    expect(text("vite.config.ts")).not.toMatch(/sourcemap/);
    for (const d of ["dist/web", "dist/storefront"]) if (existsSync(d)) for (const f of walk(d)) { expect(f).not.toMatch(/\.map$/); if (/\.(js|css)$/.test(f)) expect(text(f), f).not.toMatch(/sourceMappingURL=(?!data:)/); }
  });
});

describe("limits and files", () => {
  it("gives every change a limit, and leaves ordinary reads alone", () => {
    expect(limitFor("post", "/orders")?.name).toBe("write"); expect(limitFor("delete", "/x")?.name).toBe("write"); expect(limitFor("get", "/live")?.name).toBe("stream"); expect(limitFor("post", "/users/:id/reset")?.name).toBe("accounts"); expect(limitFor("get", "/orders")).toBeNull();
  });
  it("answers a hostile spreadsheet with one clear error", () => {
    const sheet = (xml: string) => zipSync({ "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="A" sheetId="1"/></sheets></workbook>'), "xl/worksheets/sheet1.xml": strToU8(xml) });
    const bomb = sheet(" ".repeat(40_000_000)); expect(bomb.length).toBeLessThan(200_000); expect(() => readXlsx(bomb)).toThrow("file_too_large");
    for (const b of [new Uint8Array(0), strToU8("PK"), sheet('<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&#x7FFFFFFF;</t></is></c></row></sheetData>')]) { let e: unknown; try { readXlsx(b); } catch (x) { e = x; } if (e) expect((e as Error).constructor.name).toBe("XlsxError"); }
  });
});
