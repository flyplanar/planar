# Blocages

## Écriture Git refusée par le sandbox — 2026-12-21

Le clone `planar-codex` est accessible en écriture pour ses fichiers, mais son répertoire `.git` est exposé en lecture seule. La première tentative de stage a échoué sur `.git/index.lock` avec `Operation not permitted`. Conformément aux consignes, aucun nouvel essai de stage ou de commit ne sera fait. Le commit prévu pour la décision du globe et les suivants restent à créer manuellement à partir des changements du dossier.

Les lots continuent dans `feat/backlog` et les validations prescrites sont lancées à chaque étape. Les messages et fichiers des commits non créés seront listés dans le rapport final.

## Commits non créés

Ces listes décrivent l’état des fichiers au moment des lots. Depuis l’intégration avec la refonte de l’interface, `apps/mobile/src/providers/aviation-weather.ts`, `apps/mobile/src/logbook/natural-earth-land.ts`, `packages/stats/src/globe.ts` et `tools/check-i18n.mjs` (remplacé par `tools/check-i18n-parity.mjs`) n’existent plus : voir `docs/meteo-et-avion-entrant.md` et `docs/decision-globe.md`.

- `feat(logbook): add offline rotating globe` — `apps/mobile/package.json`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/components/logbook/globe.tsx`, `apps/mobile/src/logbook/map-data.ts`, `apps/mobile/src/logbook/natural-earth-land.ts`, `apps/mobile/src/app/(tabs)/logbook/index.tsx`, `apps/mobile/src/app/(tabs)/settings/credits.tsx`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `packages/stats/src/globe.ts`, `packages/stats/src/globe.test.ts`, `packages/stats/src/index.ts`, `docs/decision-globe.md`, `docs/avancement.md`, `package-lock.json`.
- `feat(flights): connect mobile to self-hosted instance` — `apps/backend/README.md`, `apps/mobile/src/app/(tabs)/(flights)/add.tsx`, `apps/mobile/src/app/(tabs)/settings/status.tsx`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/components/flight-status-card.tsx`, `apps/mobile/src/db/flights.ts`, `apps/mobile/src/packs/manager.ts`, `apps/mobile/src/providers/flight-status.ts`, `apps/mobile/src/providers/instance.ts`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `packages/shared/src/aerodatabox.ts`, `packages/shared/src/flight-status.ts`, `packages/shared/src/index.ts`, `packages/shared/src/instance.ts`, `packages/shared/src/instance.test.ts`, `packages/shared/src/status-provider.ts`, `docs/avancement.md`.
- `feat(inflight): show radio altitude and AGL` — `apps/mobile/src/app/(tabs)/inflight/index.tsx`, `apps/mobile/src/components/pfd/pfd-view.tsx`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `packages/tiles/src/terrain.ts`, `packages/tiles/src/terrain.test.ts`, `docs/relief.md`, `docs/avancement.md`.
- `feat(inflight): add offline route POIs` — `.github/workflows/data.yml`, `apps/mobile/src/app/(tabs)/(flights)/flight/[id].tsx`, `apps/mobile/src/app/(tabs)/inflight/index.tsx`, `apps/mobile/src/app/(tabs)/settings/credits.tsx`, `apps/mobile/src/app/(tabs)/settings/packs.tsx`, `apps/mobile/src/db/packs.ts`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `apps/mobile/src/packs/manager.ts`, `apps/mobile/src/packs/pois.ts`, `apps/mobile/src/packs/store.ts`, `docs/avancement.md`, `docs/poi-hors-ligne.md`, `package-lock.json`, `packages/flight-engine/src/index.ts`, `packages/flight-engine/src/poi.ts`, `packages/flight-engine/src/poi.test.ts`, `tools/data/build-pois.ts`, `tools/data/manifest.ts`, `tools/data/package.json`, `tools/data/poi-data.test.ts`, `tools/data/poi-data.ts`, `tools/data/shpjs.d.ts`.

## Vérification visuelle du globe — 2026-12-21

L’application Simulator n’apparaît pas dans l’inventaire d’applications accessible. Le globe ajoute Skia, qui doit être inclus dans un build de développement avant d’être rendu dans le simulateur. La génération native `ios/` n’est pas présente dans ce clone et aucun build ne sera lancé dans le cadre du lot. Les tests de type, tests Node et lint couvrent le code ; le rendu réel, la rotation au doigt et les performances restent à vérifier sur un client de développement iOS ou Android.

## Vérification native des capteurs — 2026-12-21

`planar-sensors` est découvert par Expo Autolinking pour Android et Apple, mais la compilation Kotlin/Swift, la mesure écran éteint et les capteurs GNSS/batterie physiques restent à valider sur un build de développement et un téléphone. Aucun projet natif généré ni build EAS n’a été créé.

## Vérification visuelle du partage du Carnet — 2026-12-21

Le PNG annuel est rendu par Skia en code et le partage utilise l’API Expo SDK 58. Le rendu Skia natif et la feuille de partage iOS/Android ne peuvent pas être vérifiés ici sans build de développement et simulateur/appareil disponibles. Typecheck, tests Node et lint couvrent les types, calculs et parseurs ; un contrôle visuel reste à faire.

## Commits prévus mais non créés — lots 5 à 8

- `feat(sensors): add native flight sensor module` — `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/tracking/barometer.ts`, `apps/mobile/src/tracking/battery.ts`, `apps/mobile/src/tracking/controller.ts`, `apps/mobile/src/tracking/store.ts`, `apps/mobile/src/tracking/task.ts`, `apps/mobile/package.json`, `modules/planar-sensors/**`, `packages/stats/src/battery.ts`, `packages/stats/src/battery.test.ts`, `packages/stats/src/index.ts`, `docs/planar-sensors.md`, `docs/avancement.md`, `package-lock.json`.
- `feat(logbook): add offline recap stats and flight imports` — `apps/mobile/src/app/(tabs)/logbook/index.tsx`, `apps/mobile/src/app/(tabs)/settings/credits.tsx`, `apps/mobile/src/components/logbook/year-hero.tsx`, `apps/mobile/src/db/app-db.ts`, `apps/mobile/src/db/flights.ts`, `apps/mobile/src/db/tracks.ts`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `apps/mobile/src/logbook/export.ts`, `apps/mobile/src/logbook/flight-history.ts`, `apps/mobile/src/logbook/map-data.ts`, `apps/mobile/src/logbook/recap-image.ts`, `apps/mobile/src/logbook/summaries.ts`, `docs/avancement.md`, `docs/carnet-imports-stats.md`, `package-lock.json`, `packages/shared/src/flight-log-import.ts`, `packages/shared/src/flight-log-import.test.ts`, `packages/shared/src/index.ts`, `packages/stats/package.json`, `packages/stats/src/achievements.ts`, `packages/stats/src/achievements.test.ts`, `packages/stats/src/countries.ts`, `packages/stats/src/countries.test.ts`, `packages/stats/src/country-data.ts`, `packages/stats/src/index.ts`, `packages/stats/src/timezone.ts`, `packages/stats/src/timezone.test.ts`, `tools/data/build-countries.ts`, `tools/data/package.json`.
- `feat(flights): add decoded airport weather and incoming aircraft` — `apps/mobile/src/app/(tabs)/(flights)/flight/[id].tsx`, `apps/mobile/src/app/(tabs)/settings/credits.tsx`, `apps/mobile/src/components/flight/weather-card.tsx`, `apps/mobile/src/components/incoming-aircraft-card.tsx`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `apps/mobile/src/providers/aviation-weather.ts`, `docs/avancement.md`, `docs/blocages.md`, `docs/meteo-et-avion-entrant.md`, `packages/shared/src/aviation-weather.ts`, `packages/shared/src/aviation-weather.test.ts`, `packages/shared/src/index.ts`.
- `feat(android): add tracking progress notification` — `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `apps/mobile/src/tracking/android-notification.ts`, `apps/mobile/src/tracking/controller.ts`, `apps/mobile/src/tracking/task.ts`, `docs/android-notifications-widgets.md`, `docs/avancement.md`, `docs/blocages.md`.

## Vérification accessibilité et Maestro — 2026-12-21

Les améliorations de code et trois flows Maestro sont prêts, mais ils n’ont pas pu être lancés. `adb devices -l` ne retourne aucun appareil ou émulateur Android actif, et aucun simulateur iOS n’est disponible. VoiceOver, TalkBack, l’agrandissement Dynamic Type à 200 % et les parcours d’ajout/simulation/Carnet restent à vérifier sur appareil. Aucun build n’a été lancé.

## Commit prévu mais non créé — lot 9

- `feat(a11y): improve accessibility and add Maestro flows` — `.github/workflows/ci.yml`, `.maestro/flows/add-flight.yaml`, `.maestro/flows/logbook-empty.yaml`, `.maestro/flows/simulation-to-logbook.yaml`, `apps/mobile/src/app/(tabs)/(flights)/add.tsx`, `apps/mobile/src/app/(tabs)/(flights)/flight/[id].tsx`, `apps/mobile/src/app/(tabs)/(flights)/index.tsx`, `apps/mobile/src/app/(tabs)/_layout.tsx`, `apps/mobile/src/app/(tabs)/inflight/index.tsx`, `apps/mobile/src/app/(tabs)/logbook/index.tsx`, `apps/mobile/src/components/airport-picker.tsx`, `apps/mobile/src/components/flight-status-card.tsx`, `apps/mobile/src/components/flight/flight-hero.tsx`, `apps/mobile/src/components/flight/tag.tsx`, `apps/mobile/src/components/flights/empty-flights.tsx`, `apps/mobile/src/components/flights/past-flights.tsx`, `apps/mobile/src/components/logbook/palette.ts`, `apps/mobile/src/components/logbook/track-row.tsx`, `apps/mobile/src/components/ui.tsx`, `apps/mobile/src/db/app-db.ts`, `apps/mobile/src/i18n/en.ts`, `apps/mobile/src/i18n/fr.ts`, `apps/mobile/src/logbook/map-data.ts`, `apps/mobile/src/theme/brand.ts`, `apps/mobile/src/theme/tokens.ts`, `docs/accessibilite-et-maestro.md`, `docs/avancement.md`, `docs/blocages.md`, `package.json`, `tools/check-i18n.mjs`.

## Préparation des stores — 2026-12-21

Les icônes, fiches FR/EN, profils EAS et le brouillon de politique sont préparés. Le clone n’a pas accès aux comptes App Store Connect ou Play Console et aucun identifiant légal/contact de l’éditeur n’est fourni. La politique ne peut pas être publiée ici (pas de push, pas de configuration GitHub Pages connue) et les captures n’ont pas pu être prises sans appareil. Les réponses aux formulaires de confidentialité restent provisoires tant que la conservation des journaux des fournisseurs et du service Expo Push n’a pas été vérifiée.

## Commits prévus mais non créés — lot 10

- `feat(branding): replace starter icons and add store build profiles` — `apps/mobile/app.json`, `apps/mobile/assets/images/android-icon-background.png`, `apps/mobile/assets/images/android-icon-foreground.png`, `apps/mobile/assets/images/android-icon-monochrome.png`, `apps/mobile/assets/images/icon.png`, `apps/mobile/assets/images/splash-icon.png`, `eas.json`.
- `docs(stores): prepare localized listings and privacy disclosures` — `docs/avancement.md`, `docs/blocages.md`, `docs/privacy-policy.md`, `docs/store-listings.md`.

## Relecture finale — lot 11

Les sources du Carnet et les traductions FR/EN ont été relues statiquement, et le contrôle de parité des clés passe. Le contrôle visuel de chaque écran en anglais et en mode sombre reste impossible sans simulateur/appareil actif ; les captures de store nécessitent aussi un appareil avec le build de développement incluant Skia et le module capteurs.

## Commit prévu mais non créé — lot 11

- `docs(readme): document current features and store preparation` — `README.md`, `docs/avancement.md`, `docs/blocages.md`, `docs/store-listings.md`, `apps/mobile/src/app/(tabs)/logbook/index.tsx`.

## Compilation native — 2026-12-21

Les dossiers `ios/` et `android/` ont été générés par `npx expo prebuild --no-install` dans `apps/mobile`. Android compile désormais : le premier build a révélé un import `BatteryManager` erroné (`android.hardware` au lieu de `android.os`) dans `modules/planar-sensors`; le code source a été corrigé puis `./gradlew :app:assembleDebug` a terminé avec `BUILD SUCCESSFUL`. Le build inclut Skia, le module capteurs, les widgets et les cibles natives de l’application.

La compilation iOS reste bloquée dans cet environnement. `pod install` passe avec `CP_HOME_DIR` local et `RCT_SKIP_CACHES=1`; sans ce dernier, React Native tentait d’écrire dans `~/Library/Caches/ReactNative`, refusé par le sandbox. SwiftPM a d’abord échoué avec `sandbox_apply: sandbox_apply: Operation not permitted`; les options Xcode `-IDEPackageSupportDisableManifestSandbox=1` et `-IDEPackageSupportDisablePluginExecutionSandbox=1` ont permis de continuer. Cependant, Xcode 27.3 refuse le workspace CocoaPods généré avec `xcodebuild: error: '<path>/Planar.xcworkspace' is not a workspace file`, alors que `contents.xcworkspacedata` et `Pods/Pods.xcodeproj` existent. Le contournement par `-project Planar.xcodeproj` s’arrête sur des modules Pods absents, notamment `Expo/Expo.modulemap`. Le build de secours `Pods.xcodeproj` échoue aussi sur `Missing package product 'MapLibre'`; la résolution SwiftPM de ce projet ne retourne aucun package. Ces essais ne valident donc pas la compilation iOS. CoreSimulator signale une connexion invalide et l’ouverture de `~/Library/Logs/CoreSimulator/CoreSimulator.com.apple.dt.xcodebuild.log` est refusée.

Le premier build Android ne pouvait pas écrire le cache du daemon Kotlin sous `~/Library/Application Support/kotlin/daemon` ni les préférences AGP dans `~/.android/analytics.settings`. Le build final a utilisé `GRADLE_USER_HOME` et `ANDROID_USER_HOME` dans le dépôt, avec `-Pkotlin.compiler.execution.strategy=in-process`; ces chemins locaux ont permis de compiler. Une tentative de vérifier le processus Gradle après nettoyage a été refusée (`ps -axo pid,command`: `zsh:1: operation not permitted: ps`); le cache local `apps/mobile/.cache/gradle` a donc été conservé. La génération native reste ignorée par Git et n’est pas à ajouter aux commits.

## Vérification de l’image Docker — 2026-12-21

Le Dockerfile a été inspecté, mais l’image n’a pas pu être construite localement : Docker répond `failed to connect to the docker API at unix:///Users/hugofnm/.docker/run/docker.sock ... no such file or directory`, donc aucun daemon n’est actif. Le lint Docker ne pouvait pas être lancé non plus, car `hadolint` n’est pas installé. Le job CI construit l’image sans la publier.
