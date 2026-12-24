# Metric definitions

An order belongs to the Dubai day it is **scheduled** for, or was created if it has no time yet. Revenue belongs to the day the service was **completed**.

| Metric | Definition |
|---|---|
| Revenue | Total minus VAT of completed orders, plus the value of a used subscription credit |
| Collected | Payments received in the period, whatever order they belong to |
| Refunds | Refunds given in the period |
| Outstanding | Unpaid part of completed orders |
| Gross profit | Revenue minus service refunds minus direct expenses (fuel, materials) |
| Net profit | Revenue minus service refunds minus all recorded expenses |
| Average order | Revenue ÷ completed orders |
| Completion rate | Completed ÷ (completed + cancelled) |
| On-time rate | Arrivals no later than the delay threshold ÷ all recorded arrivals |
| Service time | Start of washing to end of washing |
| Travel time | Departure to arrival when recorded, otherwise an estimate |
| Response time | First unanswered customer message to the next reply by a person |
| Returning customer | Completed an order in the period and another before it |
| Retention | Of customers served in the previous equal period, the share served again in this one |
| Repeat rate | Customers with two or more completed orders ÷ customers with one or more |
| Utilisation | Busy minutes ÷ scheduled shift minutes. Empty when no shift is recorded |
| Growth | Change against the previous equal period. Empty when that was zero |

## Actual and estimated

- **Actual:** orders, payments, refunds, recorded expenses, recorded times.
- **Estimated:** distance without a road-routing provider, fuel litres and cost, material cost, area contribution, capacity use, every forecast. The screen says so.
- Fuel cost is empty until the owner enters consumption and fuel price.
- Recorded fuel expenses and estimated fuel are never added together.
- Net profit depends on every expense being entered. It is a management figure, not an audited account.

Money figures are removed by the server for anyone without finance access.
