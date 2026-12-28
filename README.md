# Planar

A flight companion for passengers, on iOS and Android. Follow your upcoming flights online, watch your position **fully offline** in the air with your phone's own sensors, and keep every flight in a logbook.

> Planar is made for fun and information. It is not a navigation instrument.

## Features

- **Upcoming flights.** Status, gate, terminal, baggage belt, delays, airport weather and the aircraft's previous flight. Add a flight by number, by route, or from a boarding pass.
- **In flight, without a network.** Maps, airport plans, terrain and points of interest are downloaded before departure. In the air, Planar shows your route, altitude, speed and what you are flying over. Your position stays on the phone.
- **Logbook.** An offline globe, yearly statistics, badges, and imports from Flighty, AirTrail, myFlightradar24, OpenFlights and App in the Air. Tracks can be imported and exported as GPX, KML or CSV.
- **Friends.** Share flights through a single-use link, without an account. They are encrypted on the phone, and the relay cannot read them.
- **Widgets, notifications and Live Activities.** The next flight, delays and gate changes, at a glance.

Flight status needs a data source of your own: an AeroDataBox, FlightAware or AirLabs key, or a Planar instance.

The [privacy policy](https://flyplanar.app/en/privacy/) lists what is sent to each outside service.

## Self-hosted instance

An instance is optional. It backs up your flights, looks up their status, sends notifications while the app is closed, and has a web logbook. To install one, see [flyplanar/backend](https://github.com/flyplanar/backend), then connect it in **Settings → Planar instance**.

## Repository

| Folder                   | Contents                                                             |
| ------------------------ | -------------------------------------------------------------------- |
| `src`                    | The app: Expo SDK 58, Expo Router, TypeScript (`src/app` holds the screens) |
| `assets`, `locales`      | Icons, fonts, bundled maps and system texts                          |
| `plugins`                | Expo config plugins                                                  |
| `packages/shared`        | Data model, geodesy, flight data providers and import formats        |
| `packages/stats`         | Logbook statistics                                                   |
| `packages/tiles`         | PMTiles v3 reading and writing, for offline maps                     |
| `packages/flight-engine` | Position engine: standard atmosphere, filtering, flight phases       |
| `modules`                | Native modules                                                       |
| `tools`                  | Bundled data (airports, world map, fonts) and maintenance scripts    |

The packages are plain TypeScript that Node runs directly, so their tests need no build step.

## Development

You need Node 22.18 or later. Run these from the root of the repository:

```bash
npm install          # install every workspace
npm run data         # build the offline data (airports, map, fonts)
npm start            # start Expo
npm test             # unit tests
npm run typecheck    # TypeScript
npm run lint         # lint the app
npm run i18n:check   # compare the French and English texts
```

Planar uses native modules, so it runs in a development build and not in Expo Go:

```bash
npx expo run:ios     # or: npx expo run:android
```

Add a dependency to the app with `npx expo install <package>`.

## Help

See the [support page](https://flyplanar.app/en/support/).

## License

See [LICENSE](LICENSE).
