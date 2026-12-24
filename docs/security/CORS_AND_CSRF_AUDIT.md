# Other origins

**CORS.** The API sends no `Access-Control-Allow-*` header to anyone, including subdomains, and does not repeat the caller's origin. Office, crew portal and API share one host each, so none is needed. `Cross-Origin-Resource-Policy: same-origin` stops other sites from embedding answers.

**CSRF.** A write needs all of these:

1. a cookie marked `SameSite=Strict`
2. the header `X-Requested-With: easyswift`, which a form on another site cannot add
3. when the browser sends `Origin`, the exact scheme, host and port
4. when the browser sends `Sec-Fetch-Site`, `same-origin` or `none`

The webhook uses no cookie. Its protection is the signature.

Tests: "offers no cross-origin access to anyone", "refuses a write from another site, another scheme or another subdomain".
