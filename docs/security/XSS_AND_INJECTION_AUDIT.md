# Script, SQL and other injection

| Attack | Defence | Tested |
|---|---|---|
| Stored script | React escapes in the office; the public site escapes every value it prints | Names, services and settings holding markup shown as text |
| Reflected script | No page prints a query value | Yes |
| Script through the DOM | No `innerHTML` with outside text. The policy forbids inline scripts | Policy test |
| SQL | Parameters everywhere. Sort columns come from a fixed list; `%` and `_` in searches are escaped | Hostile text in every search, hostile sort |
| Spreadsheet formula | Cells starting with `=`, `+`, `-`, `@` are made harmless | Yes |
| Path traversal | Files are opened by record id, never by a name from the request | File tests |
| Hostile picture | Type is read from the bytes. Served with a fixed type and `nosniff` | HTML and SVG named as JPEG refused |
| Hostile workbook | Size after unpacking is limited; anything malformed gives one error | Yes |
| Request to an inside address (SSRF) | https and public addresses only, checked again at each redirect. Map links from customers are never opened | Private, link-local and encoded addresses refused |
| Open redirect | Redirects go only to fixed hosts | Code review |

Arabic text, names and symbols are stored as written. Nothing is removed from what a customer types.

**What remains:** a name that changes its address between the check and the connection (SEC-36). Pictures are not scanned for viruses.
