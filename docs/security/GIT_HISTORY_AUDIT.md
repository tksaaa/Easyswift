# Git history

| Check | Result |
|---|---|
| Commits read | 28 on `main`, plus local checkpoints that are not on GitHub. No tags, no other branches |
| Gitleaks over the history | 3 hits, all in commit `72207038`: the invented test keys described in [SECRET_SCAN_REPORT.md](SECRET_SCAN_REPORT.md) |
| `npm run scan:secrets -- --history` | 186,138 added lines, 0 findings |
| Environment files ever committed | None, apart from the two `.example` files, which hold no values |
| Deleted files | Three fonts and two older documents. Nothing private |
| Author address | GitHub's no-reply address on every commit |
| Unreachable objects | 3 files and 3 trees in the local copy only |

The history was not rewritten and does not need to be. The repository is public: copies made by others cannot be recalled, so a secret must never be committed even for a moment.

CI now scans the whole history on each push.
