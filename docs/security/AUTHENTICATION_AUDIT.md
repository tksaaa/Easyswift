# Authentication

Two doors in production. Cloudflare Access opens the host, then the person signs in to EasySwift.

| Control | State |
|---|---|
| Access token | The Worker checks signature, audience, issuer and expiry itself. An `email` header alone is worth nothing |
| Identity match | The session must belong to the person Access named |
| Password storage | scrypt N=16384, r=8, p=5, 16-byte salt, from the platform library. Older PBKDF2 hashes open once and are replaced |
| Password length | 12 characters or more |
| Unknown user | Same answer and same work as a wrong password |
| Guessing | 8 tries in 15 minutes per account, 30 per address |
| Session | Random token, only its hash is stored. `HttpOnly`, `Secure`, `SameSite=Strict`, `__Host-` |
| End of session | 12 hours idle, 7 days in all. At once when the person is disabled, resets or changes the password, or is signed out by an administrator |
| Fixation | A new token at sign-in and at every password change |
| First owner | One-time token. Refused once an owner exists |
| Self-registration | None |
| Development sign-in | No route exists for it in production |
| Reset | An administrator gives a temporary password that must be changed. There is no reset link by email, so none can leak |
| Second factor | Not in EasySwift. It comes from Cloudflare Access and **was not verified** (SEC-30) |

## Worth knowing

- scrypt takes a little over a tenth of a second (125 ms for a whole sign-in on the test computer). That is more than the free Workers plan promises. If the plan stops it, the old hash stays and nobody is locked out, but new passwords need Workers Paid.
- **Going back to the earlier version after release:** it cannot read scrypt. Anyone who signed in meanwhile would need a new password. Prefer a fix over a rollback.
- Someone who knows a staff email could use up that account's 8 tries. They must pass Access first.
