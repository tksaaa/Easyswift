# Headers

| Header | Value |
|---|---|
| `Content-Security-Policy`, public site | `default-src 'none'`, own scripts, styles, fonts, pictures and film only. Nothing inline |
| Same, office and crew | Own scripts only. Inline **styles** allowed (SEC-34). The map provider's origin for pictures and connections |
| Same, API | `default-src 'none'` |
| Framing | `frame-ancestors 'none'` and `X-Frame-Options: DENY` |
| `Strict-Transport-Security` | `max-age=31536000`, live only. No `includeSubDomains`, no `preload`: the other subdomains were not checked |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | Everything off. Camera for the office and crew portal only |
| `Cross-Origin-Opener-Policy`, `-Resource-Policy` | `same-origin` |
| `Cache-Control` | `no-store` on private pages and API answers |
| `X-Robots-Tag` | `noindex` outside the public site |

They are on every answer, including redirects, unknown hosts and errors. Files served without the Worker get theirs from `apps/web/public/_headers`, which was read from the local server.

**Live site on 24 December 2026, after the release:** the public host sends all of these, http moves to https with 308, and a write over http gets 403. Browsers that visited earlier keep the older HSTS rule until they see the new one. The office was not read from inside, because it needs a sign-in.

Cloudflare adds its own statistics script to the public pages. The policy blocks it, which only leaves a message in the browser's console.
