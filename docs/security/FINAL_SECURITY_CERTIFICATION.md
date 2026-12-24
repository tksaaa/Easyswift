# Final security certification

24 December 2026. The verdicts cover what was tested, on this computer. They are not a promise that no weakness exists.

| Verdict | | Why |
|---|---|---|
| LOCAL_SECURITY | **PASS** | All tests, scans, build and dry runs below |
| APPLICATION_SECURITY | **PASS** | No open critical or high finding. Every role tried on every endpoint |
| DATABASE_SECURITY | **PASS** | Parameters, triggers and simultaneous writes tested; local restore complete |
| AI_AGENT_SECURITY | **PASS** | Injection, approvals, budget and rights tested with a stand-in model. No real provider is connected |
| SECRET_MANAGEMENT | **PASS** | Files, builds and history scanned; no real secret. The secrets set on Cloudflare were not listed |
| INFRASTRUCTURE_SECURITY | **NOT_VERIFIED** | The Cloudflare dashboard was not checked. GitHub protection is off |
| PRODUCTION_SECURITY | **NOT_READY** | The live system still runs the earlier code, and the items above are open |

## Acceptance gates

| Gate | Result |
|---|---|
| Critical, high | 0, 0 |
| Secrets in the code to be deployed | 0 |
| Unauthorised administration, records of others, money changes, approval bypass, sending | 0 found |
| Exploitable SQL or script injection | 0 found |
| Development sign-in in production configuration | None |
| Public access to private files | None through the application. Bucket switch not checked |
| Security tests | 39 of 39, and 6 on configuration and build |
| Production build | Both Workers, dry run |
| Dependencies | 0 known weaknesses |
| Secret and history scan | Done |
| Headers | Tested locally. Live after release |
| Backup | Local drill passed. Cloudflare drill not done |

## Results

| Check | Result |
|---|---|
| Unit and integration tests | 303 of 303, 13 files |
| The same, repeated | 25 further full runs, all passed. See the note |
| Browser tests | 44 of 44 |
| Types, lint | Clean |
| Production build, dry run of both Workers | Passed |
| Schema and migrations agree | Yes |
| `npm audit` | 0 |
| Secret scan, files and history | 0 |
| Restore drill | 122 tables, 4,515 rows, all match |

**Note.** One full run had a single failing test. Its name was not kept, and it never returned: 18 more runs passed as they were, 7 of them with every processor core busy. One test waited only a second for background work; it now waits longer, and the 25 runs above came after that. The cause is likely but not proven.

## To reach READY

1. Approve and make the release, then repeat the outside checks.
2. Finish the Cloudflare and GitHub steps in [OWNER_SECURITY_ACTIONS.md](OWNER_SECURITY_ACTIONS.md).
3. Restore a backup once on Cloudflare, in a separate database.
4. Legal review of the privacy notice.
