# Build and release

| Control | State |
|---|---|
| Rights of the workflow token | Read only |
| Actions | Pinned to a full commit. A test keeps it so |
| Untrusted pull requests | `pull_request` only, never `pull_request_target`. No secrets in CI |
| Text from outside in shell lines | None. Tested |
| Credentials left in the checkout | Off |
| Checks | Secrets with history, dependencies, types, lint, tests, production build, migrations, documents, browser tests |
| Deployment | By hand, from `main`, with the environment's name typed again |
| Source maps | None published. Tested |
| Secret scanning and push protection | On |
| Branch protection | **Off** (SEC-28) |
| Environments with a reviewer | **None** (SEC-29) |
| Dependabot | **Off** (SEC-33) |

The releases so far were made from the owner's computer, not by this workflow. The new CI steps, including the scan of the whole history, passed on GitHub. The first browser run there failed on one test that read a reply after the page had left; the test was corrected.
