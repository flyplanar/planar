# Module `planar-sensors`

The local module uses the Expo Modules API generation supported by Expo SDK 58. Its Kotlin and Swift implementations are discovered from `modules/planar-sensors` through `expo.autolinking.nativeModulesDir`; no generated `ios/` or `android/` directory is required in source control.

## Data collected

- Android reads `TYPE_PRESSURE` at one-second intervals and keeps the listener active while the location foreground service and JavaScript task are alive. `GnssStatus` reports satellites in view, satellites used in the latest fix, and their mean antenna C/N0 in dB-Hz. Android documents `getCn0DbHz` and `usedInFix` as separate values; the displayed signal mean only includes satellites used in the fix.
- iOS reads relative altitude and pressure with `CMAltimeter`, and exposes Core Motion absolute altitude, accuracy, and precision where the device supports the API. Apple documents absolute altitude as meters relative to sea level. The existing Expo Sensors config supplies `NSMotionUsageDescription`.
- Public Core Location location objects expose position, altitude, and accuracy rather than a per-satellite status feed, so the iOS PFD does not invent a satellite count.
- Battery level and charging state are sampled locally at tracking start, at most every five minutes during location batches, and at stop. The track screen estimates battery percentage points per hour from non-charging adjacent samples no more than 15 minutes apart. It shows no estimate if fewer than ten valid minutes were recorded. Android battery level is reported as an integer percentage by the platform and therefore has lower resolution.

## Validation boundary

The package is present in Expo Autolinking's Android search result, and the shared TypeScript, unit tests, and mobile lint pass. Native compilation, screen-off barometer delivery, live GNSS readings, and battery drain against a physical device still require a development build and device checks. The module uses only platform APIs and the Expo Modules Core already included by SDK 58.

## References

- [Expo SDK 58 reference](https://docs.expo.dev/versions/v58.0.0/)
- [Expo local modules](https://docs.expo.dev/modules/get-started/)
- [Expo autolinking](https://docs.expo.dev/modules/autolinking/)
- [Apple CMAltimeter](https://developer.apple.com/documentation/coremotion/cmaltimeter)
- [Apple CMAbsoluteAltitudeData](https://developer.apple.com/documentation/coremotion/cmabsolutealtitudedata)
- [Apple CLLocation altitude and accuracy](https://developer.apple.com/documentation/corelocation/cllocation)
- [Android GnssStatus](https://developer.android.com/reference/android/location/GnssStatus)
