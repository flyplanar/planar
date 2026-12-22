# Mobile network audit

Updated: 21 December 2026

This inventory covers requests initiated by `apps/mobile`. App-owned `fetch` calls and Expo
FileSystem downloads use the generic `Planar/0.1.0 (mobile)` User-Agent. Expo Notifications owns
the token-registration requests described below and supplies its own headers. Bundled map assets
are copied from the application bundle and do not call a remote map tile service. MapLibre renders
the local PMTiles and glyph files.

## Requests

| Feature and destination | Method and request data | URL exposure | Deadline and handling |
| --- | --- | --- | --- |
| Usual route lookup — adsbdb | GET; normalized flight number | Flight number in path | 15 s; non-success status and invalid data become errors. |
| Flight status — AeroDataBox gateways | GET; flight number and date; selected gateway API key in request headers | Flight number and date in path | 20 s including JSON body; auth, quota, HTTP and format errors are mapped. Automatic refresh is throttled and quota failures back off for an hour. |
| Flight status — FlightAware | GET; flight designator and time window; API key in `x-apikey` | Flight designator and search dates in path/query | 20 s including JSON body; provider errors are mapped. Automatic refresh is throttled and quota failures back off for an hour. |
| Flight status — AirLabs | GET; flight designator and API key | Flight designator and API key in query | 20 s including JSON body; provider errors are mapped. AirLabs documents `api_key` as a required query parameter, so the app cannot move this key to a header without changing provider or proxy. [AirLabs Flight API](https://airlabs.co/docs/flight) |
| Flight status / watch — configured Planar instance | GET status: flight number, date, departure and arrival; POST watch: the same details, locale and Expo Push token in JSON; bearer token in `Authorization` | Status query has flight number/date/airport codes in path/query. Watch details are in the POST body. | 15 s; status and response shape are checked; a failed watch is not saved locally. |
| Instance page — configured Planar instance | GET `/health` every 2 s while the page is in front, for the response-time chart; GET instance name and version, then the list of saved flight and track identifiers with the space used, or the account of the token when the instance has no backup; bearer token in `Authorization` for the last one only | No personal data in the URL. | 10 s; any failure shows the instance as unreachable. Nothing is sent and nothing is stored; requests stop when the page is left. |
| Expo Push token enrolment | Expo Notifications SDK POSTs native device push token, device ID, application ID, EAS project ID, token type and development/production mode to `exp.host`; an automatic token refresh may later send device ID, native token, app ID, type and mode to `push/updateDeviceToken`. | No flight details in the URL. | Expo Notifications controls headers, error handling and retries; this app cannot set its User-Agent or a request deadline through the public SDK method. Initial enrolment occurs only when adding a remote watch. [Expo SDK 58 Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/) |
| METAR and TAF — AviationWeather.gov | GET; four-letter airport code | Airport code in query | 15 s including JSON body; `204` means no report, malformed and HTTP errors are surfaced. Results are cached in memory for five minutes. |
| Incoming aircraft — adsb.lol | GET; aircraft registration | Registration in path | 15 s; `204`/`404` mean no result, `429` is surfaced. Results and duplicate requests are cached in memory for 90 s. |
| Aircraft photo — Planespotters.net (off by default) | GET; aircraft registration, then the image itself; the publisher’s contact address is in the User-Agent, as their terms require | Registration in path | 15 s; any failure hides the photo. Answers are cached in memory for 12 h (24 h allowed); images are never written to storage. |
| Airport plan — configured Overpass endpoint | POST; airport latitude/longitude and query in form body | Coordinates are not in the URL | 120 s; HTTP errors and Overpass `remark` errors are rejected. Downloaded plans are reused for 30 days. |
| Offline map manifest and PMTiles ranges — configured data host | GET; public manifest/file names and byte ranges | File name in path; byte range in `Range` header | 20 s per request including body; non-success and short reads are rejected. |
| World map and POI data downloads — configured data host | Expo FileSystem GET; public files | Public file name in path | 10 min for world pack, 90 s per POI shard; manifest sizes are verified and partial files are removed. |
| Terrain — AWS Terrain Tiles | Expo FileSystem GET; zoom and tile coordinates | Tile coordinates in path identify coarse terrain areas selected from a saved flight route | 90 s per tile; empty, oversized and invalid PNG downloads are rejected and temporary files removed. |

## Data and limits

No app-owned request contains a passenger name, email address, account identifier, boarding pass
contents or the live GNSS track. Flight numbers, dates, airport pairs and registrations are travel
context and may be personal when linked to someone; provider GET APIs put these values in URL paths
or queries. Terrain tile coordinates can also reveal coarse geographic context. These URL fields
cannot be moved to request bodies without changing provider APIs or introducing a proxy. Airport-plan
queries send coordinates in the POST body. A configured Planar instance receives watch details and
the Expo Push token for remote monitoring. Providers and hosting services can see the connection IP
address; app-owned HTTP also sends the documented User-Agent.

API keys for AeroDataBox and FlightAware use headers. The AirLabs endpoint requires its API key in
the URL query; this remains a provider-specific exception. The key is not logged by app code, but
the provider necessarily receives it as part of the URL. User-configured map-data and Overpass
endpoints must be public HTTPS bases without credentials, query parameters or fragments. No app
request includes a device advertising identifier or analytics payload.

All network errors are handled at the calling feature boundary; messages avoid logging request
headers or credentials. Public map, terrain and POI downloads remain optional and are started when
preparing offline data. The local basemap does not fetch remote tiles while rendering.
