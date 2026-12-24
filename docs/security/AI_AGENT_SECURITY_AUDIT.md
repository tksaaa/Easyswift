# AI agent

The controls and their reasons are in [../AI_SECURITY.md](../AI_SECURITY.md). This audit checked them in the code and ran the tests.

| Attack | Result |
|---|---|
| Hidden orders in a message, page or file | Treated as data. No extra tool or right |
| Tool outside the person's rights | Not offered, refused and logged |
| Approval used twice, or for changed content | Refused. It is bound to a fingerprint of the content and used once |
| Approving one's own way past the owner | Only `ai.approve`, held by the owner |
| Spending past the budget, also at the same moment | Refused. The amount is held first |
| Sending or publishing directly | No such tool |
| Customer details to a provider or a web search | Phones and emails hidden; a search holding them is refused |
| Reading an inside address | Refused |
| Provider key in an answer, list or log | Not found in any |
| Starting by itself | No schedule starts agent work |
| Shell, SQL, Cloudflare | No such tool |

This audit added: the task stream closes when the right is lost (SEC-10) and signed links are compared in constant time (SEC-11).

**Limits of this check:** the model was a stand-in. A real one was not attacked. Names typed inside free text can reach a connected provider.
