# Mobile network audit

Updated: 22 December 2026

This inventory covers requests initiated by `apps/mobile`. App-owned `fetch` calls and Expo
FileSystem downloads use the generic `Planar/1.0.0 (mobile)` User-Agent. Expo Notifications owns
the token-registration requests described below and supplies its own headers. Bundled map assets
are copied from the application bundle and do not call a remote map tile service. MapLibre renders
the local PMTiles and glyph files.

## Requests

| Feature and destination | Method and request data | URL exposure | Deadline and handling |
| --- | --- | --- | --- |
| Usual route lookup — adsbdb | GET; normalized flight number | Flight number in path | 15 s; non-success status and invalid data become errors. |
| Flight status — AeroDataBox gateways | GET; flight number and date; selected gateway API key in request headers | Flight number and date in path | 20 s including JSON body; auth, quota, HTTP and format errors are mapped. Automatic refresh is throttled and quota failures back off for 15 minutes. Every request is counted against a monthly limit and blocked past it (see [`vols-en-direct.md`](vols-en-direct.md)); route search, previous flight and past flights use the same path. |
| Flight status — FlightAware | GET; flight designator and time window; API key in `x-apikey` | Flight designator and search dates in path/query | 20 s including JSON body; provider errors are mapped. Automatic refresh is throttled and quota failures back off for 15 minutes. Every request is counted against a monthly limit and blocked past it (see [`vols-en-direct.md`](vols-en-direct.md)); route search, previous flight and past flights use the same path. |
| Flight status — AirLabs | GET; flight designator and API key | Flight designator and API key in query | 20 s including JSON body; provider errors are mapped. AirLabs documents `api_key` as a required query parameter, so the app cannot move this key to a header without changing provider or proxy. [AirLabs Flight API](https://airlabs.co/docs/flight) |
| Flight status / watch — configured Planar instance | GET status, previous flight and flown track: flight number, date, departure and arrival; GET route search: airports and date; GET `/v1/usage`; POST watch: the same details, locale and Expo Push token in JSON; bearer token in `Authorization` | Status query has flight number/date/airport codes in path/query. Watch details are in the POST body. | 15 s; status and response shape are checked; a failed watch is not saved locally. |
| Instance page — configured Planar instance | GET `/health` every 2 s while the page is in front, for the response-time chart; GET instance name and version, then the list of saved flight and track identifiers with the space used, or the account of the token when the instance has no backup; bearer token in `Authorization` for the last one only | No personal data in the URL. | 10 s; any failure shows the instance as unreachable. Nothing is sent and nothing is stored; requests stop when the page is left. |
| Instance discovery and account — configured Planar instance | Public GET `/v1/instance`; authenticated GET `/v1/me`; device revocation DELETE `/v1/me/device` | Instance host, over HTTPS unless its owner accepted otherwise (see below); bearer token in `Authorization` for account and revocation requests | 15 s; API and response shapes are checked. A `401` offers reconnection; it does not start a retry loop. |
| Browser sign-in — configured Planar instance | GET `/connect` opens in `WebBrowser.openAuthSessionAsync` with the exact redirect URI, random state, S256 challenge and optional device label. POST `/v1/auth/token` sends the one-time code, verifier and redirect URI in JSON. | State and challenge are in the browser URL; the code and verifier are only in the token request body. Password and OpenID Connect credentials stay in the browser. | 15 s for app HTTP; callback state is checked before code or denial. Code and verifier stay in memory and SecureStore receives only the resulting device token and the instance URL. |
| Incremental backup — configured Planar instance | GET `/v1/backup/manifest`; POST `/v1/backup/flights` with up to 200 full flight rows; PUT `/v1/backup/tracks/{id}` with one completed track’s points and battery samples; queued deletions POST `/v1/backup/deletions` | Flight IDs and track IDs are in paths or JSON; complete records and points are in request bodies, over HTTPS unless the user accepted otherwise (see below); bearer token is in `Authorization` | 30 s per request; records have SHA-256 revisions and local change fingerprints. `401` stops and requests reconnection, `413` stops with a size message, and `429` pauses until `Retry-After`. Track uploads are sequential and skipped off Wi-Fi when the Wi-Fi-only setting is enabled. |
| Backup restore — configured Planar instance | GET `/v1/backup/flights?after={id}&limit=200`; GET `/v1/backup/tracks/{id}` | Flight IDs appear in pagination query and track IDs in paths; row and point data are in response bodies | 30 s per request; complete responses are validated before inserting each page or track. Existing local flights are never overwritten, and a track with all points is inserted in one serialized SQLite transaction. |
| Expo Push token enrolment | Expo Notifications SDK POSTs native device push token, device ID, application ID, EAS project ID, token type and development/production mode to `exp.host`; an automatic token refresh may later send device ID, native token, app ID, type and mode to `push/updateDeviceToken`. | No flight details in the URL. | Expo Notifications controls headers, error handling and retries; this app cannot set its User-Agent or a request deadline through the public SDK method. Initial enrolment occurs only when adding a remote watch, which the app does by itself for each added flight and those of the next 7 days once an instance is connected and notifications are allowed. [Expo SDK 58 Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/) |
| Sharing with friends — relay named in the invitation (`relay.flyplanar.app` by default, only once the user shares or follows) | PUT, GET and DELETE `/v1/spaces/{id}`, POST `/claim`, PUT and GET `/packets/{slot}`; random tokens in `Authorization`, SHA-256 hashes and the one-time invitation in JSON, flights as an AES-256-GCM packet of fixed-size blocks | Random space identifier in path. No query. The key is never sent. | 20 s; redirects are refused, an answer larger than expected is cut off, every answer is checked, a `404` or `410` counts only in the relay’s own words, `Retry-After` is obeyed. At most once a minute on opening, after a change, and in the system’s background task. |
| METAR and TAF — AviationWeather.gov | GET; four-letter airport code | Airport code in query | 15 s including JSON body; `204` means no report, malformed and HTTP errors are surfaced. Results are cached in memory for five minutes. |
| Incoming aircraft — adsb.lol | GET; aircraft registration | Registration in path | 15 s; `204`/`404` mean no result, `429` is surfaced. Results and duplicate requests are cached in memory for 90 s. |
| Aircraft photo — Planespotters.net (off by default) | GET; aircraft registration, then the image itself; the publisher’s contact address is in the User-Agent, as their terms require | Registration in path | 15 s; any failure hides the photo. Answers are cached in memory for 12 h (24 h allowed); images are never written to storage. |
| Airport plan — configured Overpass endpoint | POST; airport latitude/longitude and query in form body | Coordinates are not in the URL | 120 s; HTTP errors and Overpass `remark` errors are rejected. Downloaded plans are reused for 30 days. |
| Offline map manifest and PMTiles ranges — configured data host | GET; public manifest/file names and byte ranges | File name in path; byte range in `Range` header | 20 s per request including body; non-success and short reads are rejected. |
| World map and POI data downloads — configured data host | Expo FileSystem GET; public files | Public file name in path | 10 min for world pack, 90 s per POI shard; manifest sizes are verified and partial files are removed. |
| Terrain — AWS Terrain Tiles | Expo FileSystem GET; zoom and tile coordinates | Tile coordinates in path identify coarse terrain areas selected from a saved flight route | 90 s per tile; empty, oversized and invalid PNG downloads are rejected and temporary files removed. |

## Data and limits

No app-owned request sends boarding pass contents or the live GNSS track. `GET /v1/me` returns the
account name and email to the phone; the request identifies the device account through its bearer
token. When backup is enabled, the chosen instance receives complete saved flight rows and completed
tracks, including point arrays, summaries and battery samples. Flight numbers, dates, airport pairs,
seat values and track points are travel data and may be personal. Provider GET APIs put some values
in URL paths or queries. Terrain tile coordinates can also reveal coarse geographic context. These
URL fields cannot be moved to request bodies without changing provider APIs or introducing a proxy.
Airport-plan queries send coordinates in the POST body. A configured Planar instance also receives
watch details and the Expo Push token for remote monitoring. Providers and hosting services can see
the connection IP address; app-owned HTTP also sends the documented User-Agent.

## Instances without a recognised certificate

iOS is told to allow plain HTTP (`NSAllowsArbitraryLoads`), because a self-hosted instance may live
at any address behind a VPN. `src/network/request.ts` holds the real rule: a request leaves over HTTP
only for the one instance whose warning sheet the user accepted. Hosts of the built-in providers stay
under App Transport Security through `NSExceptionDomains`.

A certificate the system refuses is read by the local `InstanceTrust` module, which stops the
connection before any request is sent. If the user accepts it, its SHA-256 fingerprint is kept in
SecureStore for that address (scheme, host and port), and only that exact certificate is accepted
from then on. A different one stops every request until the user connects again. Redirections are not
followed on these connections. Disconnecting or erasing the app data forgets the decision.

Before asking, the app sends one public `GET /v1/instance`, without the token, to check that a Planar
instance answers. The browser sign-in page follows the browser's own rules and shows its own warning.

API keys for AeroDataBox and FlightAware use headers. The AirLabs endpoint requires its API key in
the URL query; this remains a provider-specific exception. The key is not logged by app code, but
the provider necessarily receives it as part of the URL. User-configured map-data and Overpass
endpoints must be public HTTPS bases without credentials, query parameters or fragments. No app
request includes a device advertising identifier or analytics payload.

All network errors are handled at the calling feature boundary; messages avoid logging request
headers or credentials. Public map, terrain and POI downloads remain optional and are started when
preparing offline data. The local basemap does not fetch remote tiles while rendering.
