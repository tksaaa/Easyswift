# Dependencies

| Check | Result |
|---|---|
| `npm audit` before | 4 moderate, all one chain: `drizzle-kit` › `@esbuild-kit` › old `esbuild`. Development only |
| `npm audit` after | **0** |
| How | npm `overrides` brings esbuild 0.25.12 to that chain. `npm run db:generate` still works and finds no change |
| Unused | `@fontsource/inter` and `@turf/difference` removed. Every other package is used or is a type or build tool |
| Lock file | Committed. CI installs with `npm ci` |
| Licences | 168 packages in the product list: MIT, ISC, BSD, Apache, 0BSD, one MPL-2.0. One entry states none and should be looked at before redistribution |
| List of parts (SBOM) | `npm run sbom` prints CycloneDX 1.5 |

Large new versions exist (`@tanstack/react-table` 9, TypeScript 7). No security fix needs them, so they were left.

New versions of npm hold back install scripts that nobody approved. esbuild and workerd are listed there; builds and tests pass without the approval.
