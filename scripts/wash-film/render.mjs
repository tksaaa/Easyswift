// Offline authoring only. Render the scene without exposing a local HTTP server.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const frameDir = new URL("../../test-results/wash-film/", import.meta.url);
mkdirSync(frameDir, { recursive: true });
const files = new Map([
  ["/", "./film.html"], ["/scene.glsl", "./scene.glsl"], ["/logo.png", "../../apps/web/public/brand/logo-512.png"],
]);
const browser = await chromium.launch({
  channel: process.env.FILM_BROWSER || undefined,
  args: process.env.ANGLE === "vulkan" ? ["--enable-gpu", "--use-angle=vulkan"] : [],
});
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url()), file = files.get(url.pathname);
    return file && url.origin === "https://render.invalid"
      ? route.fulfill({ path: fileURLToPath(new URL(file, import.meta.url)) })
      : route.abort();
  });
  await page.goto("https://render.invalid/");
  console.log(await page.evaluate(() => init(1280, 608)));
  const frames = process.argv.includes("--sample") ? [216] : Array.from({ length: 336 }, (_, i) => i + 12);
  for (const index of frames) {
    const png = await page.evaluate(async (i) => {
      render(i / 24, 28, "wide", 0.5 / 24);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error("WebGL rendering failed");
      return shoot();
    }, index);
    writeFileSync(new URL(`es${String(index).padStart(4, "0")}.png`, frameDir), Buffer.from(png, "base64"));
  }
} finally {
  await browser.close();
}
