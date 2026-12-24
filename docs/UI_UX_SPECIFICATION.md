# Screens and behaviour

## Dashboard

- A side menu groups 60+ screens into Overview, Operations, Communication, Customers, Geography, Workforce, Finance, Analytics, Inventory and Administration. People see only what their role allows.
- The top bar has search (Ctrl+K), new order, notifications, theme and account.
- On phones the menu becomes a drawer and wide tables scroll inside their panel, never the page.
- One period picker is shared by all analytics. Every period is compared with an equal one before it.
- An order page shows one main button: the next sensible step. Rarer steps are in a menu.

## Field portal

- Built for a phone in sunlight: one job per card, one large button for the next step.
- Steps: accept, on the way, arrived, washing, quality check, completed.
- If the connection drops, the step stays on the phone and can be sent again. The server records it once.
- The installed app keeps only the interface. No customer data is cached on the phone.
- It never asks for the phone's location. "Navigate" opens the customer's point in a maps app.

## Public website

Home, Services, How it works, Coverage, About, Questions, Contact, Privacy, Terms, each in Arabic and English.

- The main action opens WhatsApp with a prepared message.
- The site answers "coming soon" until the owner publishes it. Staff can preview it with `?preview=1` in development.
- Prices appear only for services the owner entered. Coverage appears only after approval. Privacy and terms appear only when written.
- It never shows a map of orders, a customer or a coordinate.

## States every screen handles

| State | Behaviour |
|---|---|
| Loading | Placeholder in the shape of the content |
| Empty | Says what would appear here and offers the first action |
| Error | Says what failed, offers a retry, shows a reference number for support |
| No permission | Says so. The server refuses as well |
| Estimate | Labelled as an estimate, next to the number |
| Too little data | Says how much is needed. Shows no number |

## Accessibility

Target: WCAG 2.1 AA. Automated checks with axe run on every main screen in both languages and all four themes. Status always has text and not only colour, focus is visible, touch targets are at least 44 px on touch screens, and motion stops when the system asks for less. An automated check does not replace a test with a screen reader, which has not been done.
