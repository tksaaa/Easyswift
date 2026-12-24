# Outside services

| Service | Needed for | State | Without it |
|---|---|---|---|
| Cloudflare Workers, D1, R2, Queues, Cron | Everything | Runs in the local runtime. Never deployed | Nothing runs |
| Cloudflare Access | Staff entry | Token checks tested with a generated key | Live app hosts refuse everyone |
| Domain on Cloudflare | Addresses | In the owner's account, name not given | No live site |
| Meta WhatsApp Cloud API | Messages | Written, tested against a stand-in | Staff use their phone; orders are entered by hand |
| OpenFreeMap | Map background | Used in local tests | Lists work without the map |
| OSRM-compatible routing | Road distances | Written, tested with invented answers | Approximate distances, labelled |
| Nominatim-compatible search | Address search | Written, not tried live | Search by district name |
| Workers AI | Better reading of messages | Written, tested with a stand-in | Fixed rules |
| Card payment provider | Online payment | Not connected. Only a seam in the code | Staff record payments |
| Email provider | Sending reports | **Not built** | Reports are downloaded |

[OpenFreeMap](https://openfreemap.org/) allows commercial use and is free, with no guarantee of uptime. For a guarantee, set a paid provider's style address in Settings; the browser security policy follows it.

## Software

Exact versions are in `package-lock.json`. Fonts: IBM Plex, OFL. District points: OpenStreetMap contributors, ODbL; the credit on the map must stay.
