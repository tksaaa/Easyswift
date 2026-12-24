import type { C } from "../http";

/** Some asset bindings ignore Range. Mobile players need byte seeking even
 * during a cold load. Only the two small public movies use this fallback. */
export async function siteAsset(c: C) {
  const request = c.req.raw, range = request.headers.get("range");
  const response = await c.env.ASSETS.fetch(request);
  if (!/^\/wash\.(mp4|webm)$/.test(new URL(request.url).pathname) || response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set("accept-ranges", "bytes");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2]) || request.method !== "GET" || request.headers.has("if-range")) {
    return new Response(response.body, { headers });
  }
  const data = await response.arrayBuffer(), length = data.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(length - 1, Number(match[2])) : length - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${length}` } });
  headers.set("content-range", `bytes ${start}-${end}/${length}`);
  headers.set("content-length", String(end - start + 1));
  return new Response(data.slice(start, end + 1), { status: 206, headers });
}
