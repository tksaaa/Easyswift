# Screens and behaviour

## Dashboard

- The side menu is short: Home, Orders, Booking calendar, Customers, Team, Finance, Services and prices, Settings. Staff other than the owner also see Dispatch and WhatsApp. People see only what their role allows.
- Related pages sit in a row of tabs above the title. Every other page is under All sections and in search.
- Home shows what needs attention, four figures, today's bookings and one chart. All indicators are in the Full report.
- The top bar has search (Ctrl+K), new order, notifications, theme and account.
- On phones the menu becomes a drawer and wide tables scroll inside their panel, never the page.
- One period picker is shared by all analytics. Every period is compared with an equal one before it.
- An order page shows one main button: the next sensible step. Rarer steps are in a menu.

## Operations

- One screen for the day: a map and a board with three columns: open, washing, completed.
- One button moves a booking forward: agree the time, start, finished, confirm payment. A booking closes only when it is washed **and** paid.
- Dragging a card does the same as its button and meets the same checks.
- "Needs a person" lists the questions the WhatsApp engine could not answer.
- Each booking shows where its times and payments came from.
- A mark shows whether the screen is live. It changes by itself when something happens.

## AI agent

- Only the owner, administrators and operations managers see it.
- The chat shows the plan, each step, the sources and the cost while a task runs. A task can be stopped, and continues if the tab is closed.
- Facts, estimates and suggestions are labelled. An answer from records says which period it covers.
- Anything that leaves the system appears as a card with the exact text, recipients, cost and checks. The owner approves, rejects or edits. A changed card must be approved again.
- A service that is not connected says so and says what to do. It never pretends.

## Field portal

- Built for a phone in sunlight: one job per card, one large button for the next step.
- Steps: accept, on the way, arrived, washing, quality check, completed.
- One tap starts the wash, one ends it, one confirms the payment. The detailed steps stay available.
- If the connection drops, the step waits in a queue on the phone and is sent in order when the connection returns. The server records it once, with the time it **arrived**, not the time it was tapped. Photos and payments need a connection.
- The installed app keeps only the interface. No customer data is cached on the phone.
- It never asks for the phone's location. "Navigate" opens the customer's point in a maps app.

## Public website

Home, Services, How it works, Coverage, About, Questions, Contact, Privacy, Terms, each in Arabic and English.

- Ordering works like a restaurant menu: choose a wash, the car type, the number of cars and the extras (with the number of cars for each), then review the basket.
- Each vehicle price opens the service with that category selected. The customer can switch category in the sheet and tap an extra to add or remove it. For several cars the extra starts at one and has its own quantity control.
- Monthly subscriptions can include separately priced extras for the first wash. A credit covers only the main wash. Extras do not repeat on future visits.
- The server prices the basket and gives it a request number. WhatsApp opens with the message ready. Nothing is booked until the customer sends it, and the page says so.
- The basket on the phone holds ids and quantities only.
- Without JavaScript the same WhatsApp links still work.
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
