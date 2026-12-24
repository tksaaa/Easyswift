# Geography

## Data

| Item | Stored as |
|---|---|
| Order and customer locations | Latitude and longitude, with source, verification state and the original reading |
| Zones | GeoJSON polygons in D1 with a bounding box and area |
| Districts | Name and one reference point. 22 come from OpenStreetMap, each with its source id |
| Hexagon | H3 resolution 8 (about 0.7 km²), saved with each order |

Al Yahar and Al Kuwaitat have no coordinates because no reliable source was found. The owner can add them on the map.

## From a point to an area

1. Check the range of the coordinates. Bad ones are refused and never guessed.
2. Pick zones whose bounding box contains the point, using plain indexed columns. Then test the polygon exactly.
3. If zones overlap: highest priority, then smallest area, then code. The order of the data does not matter.
4. The nearest district within 6 km is recorded as an **estimate**, because no official district boundaries are loaded.
5. No match in any active zone means "outside coverage". No active zone at all means "unknown".

The zone is saved on the order, so later boundary changes do not rewrite history. Retired zones keep their rows for the same reason.

## Boundary checks

Closed rings, at least four points per ring, valid coordinates, no self-crossing, a real area, and at most 2,000 points. Split and merge keep the total area; a test proves it.

## Map

- MapLibre with OpenFreeMap tiles and OpenStreetMap data. Opens on the full corridor from Al Khaznah to Al Ain.
- Clusters for many orders. Orders at the same point open as a list, so each one stays reachable.
- The map and the list share filters and selection.
- If tiles fail, the list keeps working and the screen says so.
- The tile address is a setting, so the provider can change without a release.

## Outside services

| Need | Default | Live option |
|---|---|---|
| Road distance | Straight line × 1.35 at 55 km/h, labelled approximate | Any OSRM-compatible server |
| Address search | District names | Any Nominatim-compatible server |

The public OSRM and Nominatim servers are not meant for business use. Choose a paid or self-hosted one.

## Links from customers

Coordinates are read from the text of a map link. Short links are not opened, so a customer cannot make the server call an address. Staff ask for the location instead.
