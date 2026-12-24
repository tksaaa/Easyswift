# Dispatch

The system suggests; a dispatcher decides. No appointment time is ever changed automatically.

## Who can take an order

First, hard rules remove a crew: already booked, on leave, outside the shift, at daily capacity, team unavailable, or unable to arrive in time from the previous job.

Then a score out of about 120 ranks the rest:

| Part | Effect |
|---|---|
| Distance from the previous job | −1 per km, at most −40 |
| No known previous job | −15 |
| Share of the day already filled | up to −30 |
| Crew based in the same zone | +20 |

The three best are shown with their reasons. Equipment is not scored yet; it is recorded per team for the dispatcher to check.

## Grouping nearby orders

Orders are walked in time order and joined when the next stop is within 9 km (a setting), reachable in time, and the wait is under 90 minutes. A group has at most six.

## Routes

Two orders of stops are compared: the promised appointment times, and always going to the nearest next stop. The screen marks stops that would be late. The dispatcher can reorder by hand and save the plan for a crew, who see it in the portal with links to a navigation app.

This is a simple method, not a mathematically best route. Without a road-routing provider, distances are approximate and labelled.

## Double bookings

Assigning a crew writes one row for each 15 minutes, for the team and for every member, including a travel buffer. The database refuses a second row for the same person and time. This holds even if two dispatchers press at once; a test covers it.
