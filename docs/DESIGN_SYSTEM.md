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
- Radius about 10 px for fields and buttons, 19 px for panels, 26 px for the menu and the yard.

## Depth

One light from above. Shadows use the colour of the ground (`--cast`), so they stay warm in Sand and dark in Night.

| Token or class | Use |
|---|---|
| `--e1` | Panels resting on the page |
| `--e2` | Figures and menus that float |
| `--e3` | The side menu, the dock, the yard, dialogs |
| `solid` | Main actions. White text on `--face`, which defaults to `brand` |
| `raised` | Secondary actions, the chosen segment, icon tiles |
| `press` | Moves down slightly when pressed |

Gold marks the page you are on and, on small screens, the new-booking button. Data charts stay flat: a 3D chart distorts the values.

## Today's yard

The home page opens with a 3D scene (`components/yard.tsx`, `components/yard-scene.ts`, drawn with three.js).

- It reads `/ops/board`, the same list as Operations. One car per car booked. Dusty is open, foamed is washing, shiny is completed. A car moves to the next pad when its booking does.
- The van is the business, not a booking, and is always there. Its side carries the owner's logo file unchanged. Car shape and colour show the stage only, not the customer's real vehicle.
- A pad has limited spaces (6, 3 and 6 on a wide screen; 4, 2 and 4 on a phone). The label always gives the full count.
- The labels are ordinary links, so the counts work without WebGL, with a keyboard and with a screen reader.
- three.js is a separate file, loaded only on this page. Drawing stops when the scene is out of sight, and nothing moves when the device asks for reduced motion.

## Components

`apps/web/src/components`: `ui` (buttons, badges, dialogs, states), `form`, `data-table`, `charts`, `map`, `range`, `resource` (list and form for a record type), `theme`, `agent-bits` (messages, plans, approval cards, cost and source labels).

## Customer artwork

Posters and videos use the original logo file on its own background. Arabic is drawn with the same font. An English version of the logo was not supplied, so none is used.
