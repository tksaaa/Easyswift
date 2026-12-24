# Area analytics

Definitions are in [METRICS.md](METRICS.md).

## Screens

- **Heatmap:** orders, revenue, contribution, customers or returning customers per hexagon, with a service filter.
- **Districts and zones:** orders, revenue, customers, average order, service and travel time, recorded expenses, estimated fuel, growth, peak hour, top service, retention.
- **Profitability:** recorded costs and estimated costs in separate columns.
- **Coverage gaps:** demand from outside active zones.

## Privacy

A hexagon with fewer than three customers is not shown, and the screen says how many were withheld. The minimum is a setting. Otherwise one house could be read off the map. Aggregates never include names or exact points.

## Suggestions

Fixed rules, each shown with its numbers. Nothing is suggested below ten orders.

| Suggestion | Rule |
|---|---|
| Add a team | No team is based in a zone with demand, or more than 80% of its capacity is used |
| Trips cost too much | Average trip is over 1.5 times the middle zone |
| Growing | Orders up 25% or more |
| Market here | Loyal but few customers, or orders down 25% or more |
| Expand | Five or more requests from a district outside coverage |

They point to a question. They do not prove a cause.

## Limits

District figures use the nearest reference point, so orders near a border may count for the neighbour. Loading official boundaries would fix this.
