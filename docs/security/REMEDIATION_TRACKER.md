# Remediation tracker

| ID | Severity | Finding | State | Proof |
|---|---|---|---|---|
| SEC-01 | MEDIUM | Pages were served over plain HTTP | Done | moves plain HTTP to HTTPS and accepts no write over it |
| SEC-02 | MEDIUM | A session in use never ended | Done | ends a session after seven days even when it is used every hour |
| SEC-03 | LOW | The session stayed the same after a password change | Done | gives a new session when the password changes and voids the old one |
| SEC-04 | MEDIUM | Password hashing below current guidance | Done | stores new passwords with scrypt and moves an older hash over at the next sign-in |
| SEC-05 | LOW | Origin check compared the host only | Done | refuses a write from another site, another scheme or another subdomain |
| SEC-06 | LOW | Unknown fields were ignored instead of refused | Done | refuses fields nobody asked for, so none can be slipped in |
| SEC-07 | MEDIUM | Request size trusted what the sender declared | Done | stops reading a body that is too large, with or without a declared length |
| SEC-08 | MEDIUM | Changes, exports, documents and live connections had no limit | Done | limits exports, sign-out storms and live connections for each person |
| SEC-09 | LOW | 429 did not say when to try again | Done | answers 429 with the time to wait |
| SEC-10 | LOW | An open live connection outlived the right to it | Done | closes an open stream when the person is signed out, disabled or loses the permission |
| SEC-11 | LOW | Signed media link compared with `!==` | Done | opens a signed media link only while it is valid and unchanged |
| SEC-12 | MEDIUM | A refunded booking could close as paid | Done | does not close a washed booking whose money was given back |
| SEC-13 | MEDIUM | Pressing twice issued two documents | Done | issues one document for one press |
| SEC-14 | LOW | An expense key reused for another expense was accepted, and a payment could carry an impossible date | Done | refuses an expense key used for something else, and a payment dated before the business |
| SEC-15 | MEDIUM | A small workbook could unpack to a very large one | Done | survives a workbook that lies about its size, and one with impossible characters |
| SEC-16 | MEDIUM | Erasing a customer left copies of their messages | Done | removes a customer's stored webhook text and open questions with everything else |
| SEC-17 | LOW | The webhook's subscription token could be guessed without limit | Done | limits guessing of the subscription token |
| SEC-18 | LOW | Headers: HSTS covered every subdomain, and some answers had none | Done | sends the protective headers on every kind of answer, and HSTS for this host only |
| SEC-19 | LOW | The public site's policy allowed inline styles | Done | sends the protective headers on every kind of answer, and HSTS for this host only |
| SEC-20 | LOW | Built files served without the Worker had no protective headers | Done | Read from the local server |
| SEC-21 | LOW | Retrying failed work needed only a read permission | Done | refuses every role every endpoint outside its permissions |
| SEC-22 | LOW | Media from Meta trusted its declared size | Done | None of its own: it uses the reader tested under SEC-07 |
| SEC-23 | LOW | A misspelt setting was accepted | Done | accepts a complete production environment and refuses unsafe ones |
| SEC-24 | MEDIUM | Known weakness in an old esbuild inside a development tool | Done | `npm run scan:deps` in CI |
| SEC-25 | LOW | The secret scan did not read the history | Done | `npm run scan:secrets -- --history` in CI |
| SEC-26 | INFORMATIONAL | Two packages were installed and never used | Done | Build and tests |
| SEC-27 | MEDIUM | Production still runs the code from before these fixes | Waiting for the owner | Approve the release |
| SEC-28 | MEDIUM | `main` has no protection on GitHub | Waiting for the owner | Require a pull request and the CI checks, block force pushes |
| SEC-29 | MEDIUM | The deployment environments have no reviewer | Waiting for the owner | Create `production` and `staging` with a required reviewer before storing any token |
| SEC-30 | MEDIUM | A second factor depends on Cloudflare Access and was not checked | Waiting for the owner | Require a second factor for the owner and administrators |
| SEC-31 | MEDIUM | Cloudflare account settings were not checked | Waiting for the owner | Follow OWNER_SECURITY_ACTIONS |
| SEC-32 | MEDIUM | Backups are in the same Cloudflare account | Waiting for the owner | Copy one backup a month elsewhere, encrypted |
| SEC-33 | LOW | Dependabot alerts are off | Waiting for the owner | Turn on alerts and security updates |
| SEC-34 | LOW | The office policy allows inline styles | Accepted | Accepted. Look again when those libraries support a nonce |
| SEC-35 | LOW | Ordinary reads have no limit of their own | Accepted | Accepted. Cloudflare rate rules can be added |
| SEC-36 | LOW | The agent's web reader resolves a name before it connects | Accepted | Accepted |
| SEC-37 | INFORMATIONAL | No outside penetration test and no legal review | Waiting for the owner | Consider one before connecting Meta and payments |

## Next action

The owner approves the release. Order: push, database migrations 0009 and 0010, office Worker, storefront Worker, then the checks in [OWNER_SECURITY_ACTIONS.md](OWNER_SECURITY_ACTIONS.md).
