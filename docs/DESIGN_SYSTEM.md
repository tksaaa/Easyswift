# Design system

## Logo

The owner's logo is used as supplied, resized only, in `apps/web/public/brand`. It is never recoloured, redrawn or converted to vector. The brand blue `#35559E` and gold `#EDBF69` come from it.

## Themes

| Name | Value | Character |
|---|---|---|
| أزرق, Blue | `light` | Brand blue on cool white |
| رملي, Sand | `sand` | Desert sand surfaces with brown accents |
| لؤلؤي, Pearl | `pearl` | Neutral grey with ink accents |
| ليلي, Night | `dark` | Deep navy for low light |

- **Website:** the owner picks the default in Settings › Website. Visitors can change it, and their choice is kept in their browser.
- **Dashboard and field portal:** each person picks their own. It is kept on that device.

To add a theme: add its name to `THEMES` in `packages/shared/src/settings.ts`, its colours to `apps/web/src/styles.css` and `apps/web/public/site.css`, and its label to `i18n-ui.ts`. The rest follows.

## Colour tokens

| Token | Use |
|---|---|
| `bg`, `panel`, `sunk` | Page, card, inset |
| `ink`, `mute` | Main and secondary text |
| `line` | Borders |
| `brand`, `brand-ink`, `tint` | Actions, links, selection |
| `good`, `warn`, `bad` and their tints | Status only |
| `c1` to `c6` | Chart series, in fixed order |
| `seq` | Single-hue scale for heatmaps |

Chart colours were checked for colour-blind separation. A series keeps its colour when filters change.

## Order status colours

| Status | Colour |
|---|---|
| Draft | Grey |
| Awaiting confirmation, confirmed | Blue |
| Scheduled | Purple |
| Assigned | Cyan |
| On the way, arrived | Amber |
| Washing, quality check | Orange |
| Completed | Green |
| Cancelled | Red |

## Type and space

- Inter for Latin and IBM Plex Sans Arabic for Arabic, served from our own files (OFL licence).
- Body 15 px. Numbers use equal widths, so columns line up.
- Radius 6 px for fields and 8 px for panels. Depth comes from borders, not shadows.

## Components

`apps/web/src/components`: `ui` (buttons, badges, dialogs, states), `form`, `data-table`, `charts`, `map`, `range`, `resource` (list and form for a record type), `theme`, `agent-bits` (messages, plans, approval cards, cost and source labels).

## Customer artwork

Posters and videos use the original logo file on its own background. Arabic is drawn with the same font. An English version of the logo was not supplied, so none is used.
