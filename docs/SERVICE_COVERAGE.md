# Coverage and zones

Five zones exist as proposals, **without boundaries and switched off**:

| Code | Proposed area |
|---|---|
| Z01 | Al Khaznah and west |
| Z02 | Al Saad, Al Yahar, Al Salamat |
| Z03 | Western Al Ain |
| Z04 | Central and northern Al Ain |
| Z05 | Eastern and southern Al Ain |

Nobody but the owner knows where the crews really go, so no line was drawn. The polygons in test data are invented and marked as synthetic.

**Al Amrah** is a separate zone with its own rule for the minimum number of cars. It also waits for a boundary. See [GEOGRAPHIC_BUSINESS_RULES.md](GEOGRAPHIC_BUSINESS_RULES.md).

## What the owner does

1. Administration › Zones: open a zone and draw its boundary on the map.
2. Set the minimum order, hours, daily capacity and which services are offered there.
3. Activate it. New orders now get a zone. The travel fee is decided by a manager on each booking.
4. When all are right, mark them approved, and turn on "coverage approved" in Settings › Website to show them on the public site.

## Working with zones

| Action | Result |
|---|---|
| Edit | New orders use the new line. Old orders keep their zone |
| Split | Draw a line. Two zones replace the old one |
| Merge | One zone replaces several. |
| Switch off | It stops matching new orders |
| Delete | Allowed only if nothing refers to it |

Orders outside coverage are flagged and sent to staff. They are never refused automatically, and they feed the "requests outside coverage" report.
