# Planar — J0 : cadrage

> v2 du 2026-12-20, qui intègre les réponses du porteur de projet. Base technique : Expo SDK 58.1.4 / React Native 0.88.2 réellement installés.
> Les versions, prix, licences et tailles ci-dessous ont été vérifiés le jour même : docs et textes officiels, `npm view`, code source des paquets, mesures sur les fichiers PMTiles par requêtes Range.
> Les points incertains sont marqués **(à valider)**. Ce n'est pas un avis juridique.

---

## 1. Reformulation

1. Planar est une app iOS 17+ et Android 10+, **gratuite et open source**, sans compte obligatoire et sans traçage, qui couvre **avant / pendant / après** le vol.
2. **Avant le vol**
   - L'utilisateur ajoute un vol : numéro de vol, scan ou import de la carte d'embarquement, ou saisie manuelle.
   - Les statuts viennent de sa **propre clé API** (BYOK) ou d'une **instance Planar auto-hébergée** (Docker), à la manière d'AirTrail.
   - Tout est mis en cache local et horodaté.
3. **Préparation**
   - L'app a une carte monde légère et les pistes de tous les grands aéroports, hors ligne dès l'installation.
   - Pour chaque vol, elle télécharge le corridor détaillé, le plan des aéroports de départ et d'arrivée (taxiways, aires de stationnement, portes), le relief et les POI.
   - **Coût d'hébergement : 0 €** (GitHub Releases).
4. **Pendant le vol**
   - En mode avion, un moteur de position fusionne le GNSS et le baromètre (plus l'IMU pour les événements).
   - Quand le GNSS décroche, il bascule à l'estime avec un cercle d'incertitude.
   - Il détecte les phases du vol et enregistre la trace, en arrière-plan, en ménageant la batterie.
5. **Après le vol** : un carnet local (traces, imports, exports GPX/KML/CSV) alimente des statistiques classiques et ludiques, calculées par un module pur et testé (`packages/stats`).

---

## 2. Décisions validées (réponses du 2026-12-20)

| # | Sujet | Décision |
|---|---|---|
| D1 | Modèle | App **gratuite, open source** |
| D2 | Budget | **Quasi nul.** Aucun service payant côté projet ; l'utilisateur paie s'il veut une offre API supérieure |
| D3 | Données de vol | **Les deux modes** : (a) **BYOK dans l'app** (les licences le permettent, voir §4) ; (b) **instance auto-hébergée** facultative, mode préféré, qui apporte le push serveur |
| D4 | Carte | Approche **AirTrail / Organic Maps** : fond monde léger + couche aéroports dédiée issue d'OSM + corridor par vol. Le tout produit par GitHub Actions et servi depuis **GitHub Releases** (0 €) |
| D5 | Plateformes | **iOS 17+, Android 10 (API 29)+, pas de web** |
| D6 | Matériel | Mac + Xcode, iPhone physique, Android physique, compte EAS : dev builds locaux et EAS |
| D7 | Carte d'embarquement | **Caméra + import d'image dès J3** (module natif Vision sur iOS, car `scanFromURLAsync` d'Expo ne lit que les QR) |
| D8 | Widgets / Live Activity | **iOS d'abord** (Live Activity, Dynamic Island, widget) ; Android = notification du service de suivi + widget simple |
| D9 | Licence du dépôt | **MIT © 2026 hugofnm** (validé). Ne pas copier de code AirTrail (GPL-3) ; on ne réutilise que l'approche et des données ODbL |
| D10 | Taille des cartes | **64 Mo maximum par pack téléchargé sur le téléphone** (monde, corridor d'un vol, plan d'aéroport, relief, POI : chacun ≤ 64 Mo). Les archives sources sur GitHub Releases peuvent être bien plus grosses : l'app n'en lit que les octets utiles par Range. La taille d'un pack est calculée **avant** téléchargement, à partir des répertoires PMTiles qui donnent la longueur exacte de chaque tuile ; si le budget est dépassé, l'extracteur réduit dans cet ordre : z10 seulement près du départ et de l'arrivée, corridor plus étroit, puis maxzoom 9 (décision du 2026-12-20) |

> ForeFlight Passenger a été **retiré de l'App Store en octobre 2025** et sa carte n'est pas documentée. La référence exploitable est **AirTrail** : code lu, voir §5.2.

---

## 3. Architecture

```mermaid
flowchart LR
  subgraph Phone["App mobile (Expo SDK 58, dev build)"]
    UI["Écrans Expo Router<br/>Vols · En vol · Carnet · Réglages"]
    State["Zustand + TanStack Query"]
    DB[("expo-sqlite<br/>vols, snapshots, traces, packs")]
    FS[("expo-file-system<br/>world.pmtiles · flight-*.pmtiles<br/>airports · relief · POI")]
    Map["MapLibre RN 11.5<br/>3 sources : monde · vol · aéroports"]
    Extract["Extracteur PMTiles côté client<br/>(lib pmtiles + writer maison, Range)"]
    Engine["packages/flight-engine (TS pur)<br/>EKF · estime · phases"]
    Loc["expo-location (Airborne)"]
    Nat["modules/planar-sensors<br/>baro + GnssStatus (FGS Android)<br/>CMAltimeter (iOS)"]
    Prov["Couche fournisseurs (BYOK)<br/>AeroDataBox · FlightAware Personal<br/>AirLabs · adsb.lol · AWC"]
    Keys[("expo-secure-store<br/>clés API utilisateur")]
    W["expo-widgets (iOS)"]
  end
  subgraph GH["GitHub (0 €)"]
    CI["Actions mensuelles<br/>pmtiles extract · overlay aéroports<br/>OurAirports · POI"]
    Rel[("Releases (assets ≤ 2 Gio)<br/>world-z6 · world-z9 · z10 a/b<br/>airports-overlay · bases")]
  end
  subgraph Inst["Instance Planar auto-hébergée (facultative, Docker)"]
    API["Fastify + OpenAPI<br/>proxy fournisseurs (clé d'instance)"]
    Watch["Surveillance + push"]
    Tiles["Planet servi en Range (Caddy)<br/>extract serveur"]
  end
  Planet[("build.protomaps.com<br/>(lu par la CI uniquement)")]
  CI --> Planet
  CI --> Rel
  Extract -- Range --> Rel
  Extract -- Range --> Tiles
  Extract --> FS
  Map --> FS
  Loc --> Engine
  Nat --> Engine
  Engine --> DB
  Engine --> UI
  State --> Prov
  Prov --> Keys
  State <--> API
  Watch -.push.-> W
```

### 3.1 Dépôt (fait en J0)

```
apps/mobile              App Expo (Expo Router ; src/app = écrans uniquement)
apps/backend             Instance auto-hébergée (J3–J4), facultative
packages/shared          Modèle de données + géodésie (fait), parseur BCBP (J3)
packages/stats           Statistiques pures + constantes documentées (amorcé)
packages/flight-engine   Fusion, estime, phases (J1–J2), rejouable en test
packages/tiles           Extracteur et writer PMTiles côté client (J1)
tools/data               Scripts de la CI de données (monde, aéroports, POI)
docs/                    Cadrage, notes de conception
```

- npm workspaces ; Metro est configuré automatiquement. **Vérifié** : l'export iOS embarque bien `@planar/shared` et `@planar/stats`.
- Paquets en TypeScript « effaçable », testés par `node --test` sans dépendance. L'app sera testée avec `jest-expo` 58, Jest 30 et RNTL 14.
- CI GitHub Actions : typecheck, tests, lint.

### 3.2 Carte hors ligne à 0 € (D4) — tailles mesurées sur les planets du 2026-12-20

| Couche | Contenu | Taille | Source / hébergement | Quand |
|---|---|---|---|---|
| **Monde de base** | Protomaps **z0–5** | **15 Mo** | Embarqué dans l'app | Dès l'installation, hors ligne |
| **Monde** | Protomaps **z0–6** (sur-zoomé au-delà) | **45 Mo** | GitHub Release, régénéré chaque mois par la CI (`pmtiles extract --maxzoom=6`) | Au 1er lancement (Wi-Fi) |
| **Pistes** | Rectangles seuil→seuil→largeur, **OurAirports** `runways.csv` (domaine public ; seuils connus pour 96 % des grands aéroports, 89 % des moyens) | < 5 Mo | Embarqué (avec ~4 300 aéroports à vols réguliers) | Toujours |
| **Plan d'aéroport** (façon AirTrail) | OSM `aeroway` : runway, taxiway, taxilane, apron, terminal, gate, parking_position. Couche **à schéma maison**, superposée au fond | **0,2–3 Mo par aéroport** | La CI génère une couche monde (~180 Mo, z9–14, ODbL) ; l'app en extrait la bbox de chaque aéroport par Range | À l'ajout du vol |
| **Corridor** | Protomaps **z7–10**, ±100 km autour de la route, **plafonné à 64 Mo** (D10) | **≈ 50–55 Mo** (Paris–Nice 52, Paris–NYC 54) ; au-delà de 64 Mo, réduit automatiquement | Extraction **côté client par Range** (≈ 50 requêtes) depuis les assets « monde z0–9 » (1,6 Go) et « z10 » (2 × ~1,1 Go), ou depuis l'instance | À l'ajout du vol, Wi-Fi |
| **Relief (AGL)** | AWS Terrain Tiles terrarium z8 (open data, sans clé), décodage PNG en JS | ≈ 4–25 Mo par vol | `s3.amazonaws.com/elevation-tiles-prod` | Idem |
| **POI** | Natural Earth (DP) + GeoNames cities15000 (CC BY) embarqués ; sommets OSM/GeoNames et résumés Wikipedia par corridor | ~3 Mo embarqués + < 1 Mo par vol | Embarqué / CI / API Wikipedia (User-Agent dédié) | Idem |
| **Total** | | **≈ 65–75 Mo par vol** (en plusieurs packs, chacun ≤ 64 Mo) + 45 Mo une seule fois | | |

Pourquoi ces choix :
- **Une couche aéroports séparée** : Protomaps n'a les portes qu'à z15 et pas de polygones d'aires de stationnement. OpenFreeMap est plus riche, mais il faudrait gérer un deuxième schéma. Une couche dédiée comme celle d'AirTrail (osmium/Overpass → tippecanoe → PMTiles) s'affiche quel que soit le fond.
- **Générer la couche aéroports sans la planète OSM entière** : la planète ne tient pas sur un runner GitHub (14 Go de disque). Pistes : requêtes **Overpass** pour les ~3 000 aéroports à vols réguliers, ou réutiliser le fichier ODbL d'AirTrail (données, pas code) **(à valider en J1b)**.
- **Pas de lecture directe de `build.protomaps.com` par l'app** : Protomaps déconseille le hotlinking. Seule la CI (ou l'instance) le lit, puis republie.
- **Pas d'OfflineManager MapLibre** : il ne gère que des bbox et ne fonctionne pas avec PMTiles (issue maplibre-native #2352). L'extraction se fait donc dans notre code : lib `pmtiles` 4.5 (fflate, compatible Hermes **à valider**) et un writer PMTiles v3 d'environ 150 lignes.
- **Sources écartées** : tuiles OSM officielles (usage hors ligne interdit) ; MapTiler (bulk interdit) ; Stadia (100 Mo max) ; OpenFreeMap (3 000 tuiles / 50 Mo par téléchargement lancé par l'utilisateur ; Paris–NYC demanderait 8 packs). OpenFreeMap reste un repli de dernier recours.
- **Rendu en 3 sources** : `world` (maxzoom 6, sur-zoomée), `flight` (minzoom 7) et `airports`. Une tuile absente d'un PMTiles s'affiche vide, d'où la superposition.

### 3.3 Données de vol (D3) — ce que les licences permettent

| Fournisseur | BYOK dans l'app | Instance auto-hébergée | Gratuit | Porte / terminal / tapis | Contraintes à coder |
|---|---|---|---|---|---|
| **AeroDataBox** (RapidAPI / API.market) | ✅ (§6.1 : ne pas partager la clé ; la FAQ cite l'exemple d'une app mobile) | ✅ **multi-utilisateur** (« End Use », §5.7) | RapidAPI Basic « free forever » : 400 unités/mois ≈ **200 statuts** | ✅ (« often gate, terminal, belt ») | Lien visible vers AeroDataBox (§5.4, sans `noreferrer`) ; cache brut ≤ 7 jours, mais le vol pris peut rester dans le carnet (§5.8 « User records ») ; **ne pas afficher ses données sur la carte en vol** (§5.2 « aircraft situational displays ») ; 18 ans et plus (RapidAPI) |
| **FlightAware AeroAPI Personal** | ✅ (individuel, usage perso) | ✅ **mono-utilisateur** uniquement | 5 $/mois offerts (~1 000 appels) | ✅ + avion entrant natif | **Aucune fusion** avec une autre source temps réel sur le même vol (n°12) ; données brutes ≤ 30 jours ; probablement une carte bancaire |
| **AirLabs** | ✅ toléré | ✅ mono-utilisateur | 1 000 req./mois, « Personal Use » | ✅ (gratuit « Limited Data », **à valider**) | — |
| **adsb.lol** | ✅ sans clé | ✅ | 500 req./jour/IP | ❌ (positions seulement) | Attribution ODbL ; sert à l'avion entrant **avant** le vol |
| **aviationweather.gov** | ✅ sans clé | ✅ | 100 req./min | — (METAR/TAF) | User-Agent dédié |
| **adsbdb** | ✅ sans clé | ✅ | gratuit | ❌ (route + avion) | Routes consultables seulement, **non stockables** : aide à la saisie, puis confirmation par l'utilisateur |
| ~~OpenSky~~ | ❌ | ❌ | | | Un « live product » exige un accord écrit, même non lucratif |
| ~~Aviationstack~~ | ⚠️ | ⚠️ | 100 req./mois | | Le gratuit est limité à l'« évaluation » |
| ~~FR24 API~~ | ✅ | ✅ | ❌ (9 $/mois) | ❌ | Pas de porte ; clause anti-fusion |

Conséquences pour l'architecture :
- **Une seule source temps réel par vol**, affichée avec son attribution, avec une durée de cache propre à chaque fournisseur.
- Clés stockées dans `expo-secure-store` : jamais dans le dépôt, les logs, la télémétrie ou les variables EAS.
- **Interroger peu** (200 statuts par mois en gratuit ADB) : ~4 appels par vol (J-1, H-3, H-1, arrivée), plus un rafraîchissement manuel.

### 3.4 Push et notifications ⚠️ point nouveau

Une instance auto-hébergée **ne peut pas envoyer de push directement** à l'app publiée sur les stores. APNs et FCM exigent les identifiants du compte qui publie l'app : clé .p8 Apple, projet Firebase.

| Mode | Comment l'utilisateur est prévenu |
|---|---|
| **BYOK seul** | Rafraîchissement en arrière-plan par `expo-background-task` (≥ 15 min, non garanti), puis notifications **locales**. La Live Activity est mise à jour localement par l'app. |
| **Instance** | L'instance détecte les changements et envoie via un **relais push**. Proposition : **Expo Push Service** (gratuit ; les identifiants restent chez le compte Expo du projet ; l'instance n'envoie qu'à des jetons Expo). Les mises à jour de Live Activity **par push** sont **à valider en J4** : Expo Push ne le gérait pas à date. Sinon, mises à jour locales + push-to-start via un petit relais (Cloudflare Worker gratuit). |
| **Build perso** | Celui qui compile sa propre app avec ses identifiants peut pousser en direct (APNs + FCM). |

### 3.5 Autres choix techniques (inchangés depuis la v1)

| Domaine | Choix | Écarté, et pourquoi |
|---|---|---|
| **App** | React Native + Expo SDK 58 (dev build), TS strict | **100 % natif** : seuls la collecte Android en arrière-plan (expo-sensors coupe ses listeners en arrière-plan) et quelques API iOS l'exigent. Un module Expo local suffit. |
| **Moteur de position** | `expo-location` (`ActivityType.Airborne`, `pausesUpdatesAutomatically:false`) + module natif `planar-sensors` + **EKF 2D ENU** et estime le long de la route, en TS pur et rejouable | **Estime par IMU** : un biais de 1 mg donne ≈ 64 km d'erreur en 1 h. L'IMU sert aux événements (décollage, turbulence). |
| **Permissions** | iOS **When In Use** + `UIBackgroundModes: location`, suivi lancé par l'utilisateur ; Android FINE + **FGS `location`**, **sans** `ACCESS_BACKGROUND_LOCATION` | « Always » : inutile (vérifié dans le code d'expo-location 58.0.24) et le pire cas pour la review des stores. |
| **Stockage** | `expo-sqlite` ~58.0.19, migrations `user_version`, dépôts typés ; `expo-secure-store` pour les clés | **Drizzle** : sa doc exige `expo-sqlite@next`, qui correspond à SDK 59. |
| **État** | Zustand + TanStack Query persisté (`expo-sqlite/kv-store`) | Redux : trop lourd. |
| **Scan** | `expo-camera` (pdf417/aztec/qr vérifiés) + module natif d'import d'image (Vision iOS / ML Kit Android) + **parseur BCBP maison** testé | Lib `bcbp` : plus maintenue depuis 2024. |
| **Fuseau / soleil** | `@photostructure/tz-lookup` (CC0, ~80 Ko) ; calcul solaire NOAA dans `packages/stats` | `geo-tz` : dépend de `fs`. |
| **i18n** | `expo-localization` + `i18next`, FR + EN | — |
| **CO₂** | Facteurs DESNZ 2026 ; sans forçage radiatif en valeur principale, ×1,7 en secondaire | ICAO ICEC : sa table par type d'avion n'est pas publique. |
| **Widgets** | `expo-widgets` ~58.0.34 (Live Activity, Dynamic Island, widgets iOS) | `@bacons/apple-targets` gardé en repli. |

### 3.6 Interface utilisateur

**Principe : le cadre de l'app est natif sur chaque OS ; les écrans « de marque » sont faits maison en React Native + Skia. Aucune bibliothèque de composants tierce.**

| Type d'écran | Technologie | Pourquoi |
|---|---|---|
| **Navigation** (onglets, en-têtes, feuilles) | `expo-router` : `NativeTabs`, headers natifs, `presentation: 'formSheet'`, `Stack.Toolbar`. `NativeTabs.BottomAccessory` affiche une mini-barre « vol en cours » | Liquid Glass sur iOS 26 et Material 3 sur Android, sans rien coder |
| **Formulaires et réglages** (ajout de vol, préférences de notification, clés API) | `@expo/ui/swift-ui` (Form, Section, Picker, DatePicker, Toggle) sur iOS, `@expo/ui/jetpack-compose` sur Android. Deux fichiers `.ios.tsx` / `.android.tsx` | Contrôles réellement natifs : accessibilité, mode sombre et Dynamic Type inclus. Couche stable depuis SDK 56 |
| **Liste et fiches de vol** | Composants RN maison (`View`/`Text`), icônes `expo-symbols` (SF Symbols / Material Symbols), Reanimated 4 | Identité visuelle identique sur les deux OS, maîtrise fine de la mise en page et des tailles de texte |
| **Écran En vol (HUD)** | RN + Reanimated 4 pour les valeurs, **Skia** pour les jauges, le cap et le profil d'altitude, par-dessus MapLibre. Thème nuit dédié. Les chiffres restent de vrais `Text` pour VoiceOver/TalkBack | Rendu très personnalisé, fluide et lisible la nuit en cabine. `Gauge`/`Chart` SwiftUI existent mais sont iOS uniquement |
| **Stats, récap annuel, badges** | Graphiques **victory-native** (Skia) ; cartes partageables produites par snapshot Skia → fichier → `expo-sharing` (repli `react-native-view-shot` 6.1.1) | Images générées localement, même rendu sur iOS et Android |

- **Thème** : des *design tokens* simples (couleurs, échelle typographique, espacements) et `useColorScheme`. Le chrome natif utilise `PlatformColor` / `DynamicColorIOS`, car sur iOS 26 il prend ses couleurs dans le contenu. Unistyles 3.9 (stable sur SDK 58) seulement si le besoin apparaît (thèmes multiples, mises à jour sans re-render).
- **Typographie et accessibilité** :
  - Chiffres à chasse fixe (`fontVariant: ['tabular-nums']`) pour le HUD.
  - Côté RN : `allowFontScaling` + `maxFontSizeMultiplier` aux endroits denses.
  - **Piège @expo/ui** : `font({ size })` fige la taille sur iOS. Toujours utiliser `font({ textStyle })`.
  - Tests VoiceOver/TalkBack et tailles « accessibility » à chaque jalon.
- **Skia** : `@shopify/react-native-skia` **2.14.0** (version embarquée par SDK 58) + `victory-native` **42.0.1** (la dernière compatible).
  - Pas de Skia v3 : elle exige Vulkan 1.1, donc le Play Store ne servirait plus l'app à une partie des Android 10+.
  - Pas encore de passage au nouveau paquet `react-native-skia` 2.15 : à reconsidérer si un correctif le justifie.
- **Écartés** :
  - **React Native Paper** : look Material sur iOS ; v6 en alpha ; problèmes VoiceOver et taille de texte ouverts (#5294).
  - **gluestack v5** : repose sur NativeWind v5, encore en RC ; look générique.
  - **NativeWind v4** : fuite mémoire native ouverte (#1895), rédhibitoire pour un écran affiché des heures. NativeWind v5 : RC avec des changements cassants.
  - **Tamagui** : plugin Metro cassé sur Metro 0.88 (#4482).
  - **Couche « universelle » d'@expo/ui** : « first iteration ».
  - **HeroUI Native, Restyle, Dripsy, UI Kitten, RNE** : look de marque imposé, ou maintenance arrêtée.
  - Si Tailwind devient un souhait : **Uniwind** 1.14 (stable), pas NativeWind.

### 3.7 Correction physique

Le prompt prévoit « tu as vieilli de X µs **de moins** ». C'est faux pour un avion de ligne : à 11 km, la gravité (+43 ns sur 10 h) l'emporte sur la vitesse (−12 ns). Le passager vieillit d'environ **+31 ns de plus** (Hafele–Keating, 1971). C'est déjà codé et testé dans `packages/stats` (`timeDilationSeconds`).

---

## 4. Complexité par jalon (1 session ≈ 5 h)

Chaque sous-lot se termine dans sa session, avec code, tests, instructions et limites connues.

| Jalon | Sessions | Sous-lots |
|---|---|---|
| **J0 Cadrage** | 1 | ✅ Ce document, monorepo, modèle de données, géodésie et stats amorcées, CI |
| **J1 Cœur hors ligne** | **5** | **J1a** Spike dev build (iOS + Android) : MapLibre + monde z0–5 embarqué, tâche de localisation en arrière-plan, baromètre. Ossature (onglets, thème sombre, i18n), schéma SQLite, aéroports et pistes OurAirports embarqués. **J1b** CI de données : monde z0–6 / z0–9 / z10 sur GitHub Releases, couche aéroports OSM, POI. **J1c** Ajout manuel d'un vol, orthodromie, extracteur PMTiles côté client + writer, relief, gestionnaire de packs avec estimation de taille, « Prêt pour le vol ✅ ». **J1d** Écran En vol (carte 3 sources, vitesse sol, cap, altitudes GNSS / AGL / cabine, ETA), enregistrement de trace. **J1e** Mode simulation (rejeu ×1–×60), enregistreur brut, 3 traces de test |
| **J2 Moteur avancé** | 3 | EKF + gating, estime avec cône d'incertitude, phases (baro + vitesse), module natif `planar-sensors`, échantillonnage adaptatif, mesures batterie |
| **J3 Vols à venir** | 3–4 | Couche fournisseurs BYOK (AeroDataBox, FlightAware Personal, AirLabs, adsb.lol, adsbdb, AWC) avec attribution et caches ; recherche par numéro ; scan caméra + import d'image (module natif) + parseur BCBP ; statuts, retards, portes, historique ; instance Docker (proxy, OpenAPI) |
| **J4 Notifications** | 3 | Rafraîchissement en arrière-plan et notifications locales (BYOK) ; surveillance de l'instance + relais push ; Live Activity + Dynamic Island + widget iOS ; notification Android ; lien de partage |
| **J5 Carnet et stats** | 3 | Historique, ajouts rétroactifs et en masse, imports CSV, exports, stats classiques et ludiques avec fiches « comment c'est calculé », badges, récap annuel |
| **J6 Finitions** | 2–3 | POI survolés gauche/droite, accessibilité, écran Crédits et licences, fiches stores, politique de confidentialité, déclarations Play |
| **Total** | **≈ 21–23** | |

---

## 5. Les 3 plus gros risques et leur atténuation

### R1 — GNSS en cabine et exécution en arrière-plan (probabilité élevée, impact critique)
- **Constat** : rien de publié sur le sujet ; l'expérience des utilisateurs dit « hublot oui, couloir rarement ».
- **Constat** : un fix à froid prend 2 à 4 minutes, plus si le signal est atténué.
- **Constat** : expo-sensors coupe les capteurs Android en arrière-plan.
- **Constat** : un force-quit arrête le suivi.
- **Atténuation** :
  - **Préchauffage** : obtenir un fix à la porte, avant le mode avion.
  - **Démarrage** par l'utilisateur au premier plan, puis service de premier plan Android hébergeant baromètre et GnssStatus (module natif, J2).
  - **Estime** le long de la route, avec cône d'incertitude et un état « Estimé » bien distinct de l'état « GNSS ».
  - **Phases au baromètre**, y compris sans GNSS.
  - **Conseil** « siège hublot » et indicateur de qualité du signal.
  - **Données réelles** : enregistreur brut dès J1e et matrice de tests (alu/composite, hublot/couloir, iPhone/Android).

### R2 — Données de vol à budget nul (probabilité élevée, impact moyen)
- **Constat** : le gratuit AeroDataBox donne ~200 statuts par mois et par utilisateur.
- **Constat** : la couverture des portes est inégale (FR 79 %, IT 57 %).
- **Constat** : les licences sont hétérogènes (fusion interdite chez FlightAware, OpenSky exclu).
- **Atténuation** :
  - Interfaces `FlightProvider` avec métadonnées de licence (fusion autorisée, rétention, attribution) **appliquées par le code** et couvertes par des tests de contrat.
  - Interrogation par fenêtres (~4 appels par vol) et rafraîchissement manuel.
  - L'instance mutualise une clé AeroDataBox pour toute une famille (autorisé).
  - **Dégradation gracieuse** : horaires théoriques (adsbdb + saisie) et suivi GNSS local sans aucune clé.
  - L'heure et la source de chaque donnée sont toujours affichées.

### R3 — Politiques des stores (probabilité moyenne, impact bloquant)
- **Apple** :
  - When In Use uniquement, mode arrière-plan justifié par une fonction visible.
  - Purpose strings FR/EN précises : « position jamais envoyée ».
  - App utilisable sans localisation.
  - Jamais « navigation ».
  - Vidéo de démo.
- **Google** :
  - Pas de `ACCESS_BACKGROUND_LOCATION`.
  - FGS `location` lancé par l'utilisateur et arrêté à l'atterrissage.
  - Déclaration FGS avec vidéo.
  - Déclaration de **localisation précise** obligatoire le **27/01/2027** (catégorie live tracking).
- **Données** :
  - Les traces restent sur l'appareil ; les clés BYOK aussi.
  - L'instance appartient à l'utilisateur : le projet ne collecte rien, d'où des labels « Data Not Collected » **(à valider)**.

### Autres risques suivis
- **MapLibre RN 11.5.2** n'est testé en amont qu'avec RN 0.85 / SDK 56 : c'est le but du **spike J1a**. Ne pas utiliser `NativeUserLocation` en vol (issue #1756).
- **Extraction côté client** non éprouvée : `pmtiles` sous Hermes, redirections 302 de GitHub et ETag, writer maison. Le spike a lieu en **J1c** ; repli possible sur l'extract serveur de l'instance.
- **Bridage GitHub** en cas d'usage « significativement excessif ». Repli sur Cloudflare R2 gratuit (10 Go, egress gratuit) derrière un Worker.
- **Live Activity limitée à 8 h** et pas de push en vol : mises à jour locales, ETA affichée en date système, `staleDate`.
- **Batterie** : moins de 10 %/h n'est réaliste qu'écran éteint (~2–5 %/h estimé) ; carte affichée : 10–20 %/h.
- **Pièges SDK 58** : jamais `@next` (= SDK 59) ; ESLint épinglé en ^9 ; `File.write()` async ; les API legacy de file-system et calendar lèvent une exception.

---

## 6. Licences et attributions (écran « Crédits », J6)

- OpenStreetMap / Protomaps (ODbL, attribution obligatoire sur la carte, y compris la couche aéroports)
- AWS Terrain Tiles / Mapzen (attribution de chaque source)
- GeoNames (CC BY 4.0)
- Natural Earth et OurAirports (domaine public)
- Wikipedia (CC BY-SA 4.0)
- adsb.lol (ODbL)
- AeroDataBox (lien obligatoire en gratuit)
- tz-lookup (CC0)

---

## 7. Sources principales

**Expo et cartographie**
- Expo SDK 58 : https://docs.expo.dev/versions/v58.0.0/ — https://expo.dev/changelog/sdk-58.md — https://docs.expo.dev/guides/monorepos.md
- MapLibre RN : https://github.com/maplibre/maplibre-react-native (CHANGELOG, #1756)
- MapLibre Native PMTiles : https://github.com/maplibre/maplibre-native/issues/2352
- Protomaps : https://docs.protomaps.com/basemaps/downloads — https://docs.protomaps.com/basemaps/layers
- AirTrail : https://github.com/johanohly/AirTrail (`scripts/data/generate-airport-overlay.js`, `docs/content/docs/integrations/aerodatabox.mdx`)
- OurAirports : https://ourairports.com/data/
- Politique de tuiles OSM : https://operations.osmfoundation.org/policies/tiles/
- OpenFreeMap : https://openfreemap.org/tos/
- GitHub Releases : https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases
- Cloudflare R2 : https://developers.cloudflare.com/r2/pricing/

**Données de vol et météo**
- AeroDataBox : https://aerodatabox.com/terms/ — https://aerodatabox.com/pricing/ — https://aerodatabox.com/faq/
- FlightAware : https://www.flightaware.com/commercial/aeroapi/AeroAPI_Personal_License_Jul2026_v2.pdf
- AirLabs : https://airlabs.co/terms-of-service
- OpenSky : https://opensky-network.org/about/terms-of-use
- adsb.lol : https://www.adsb.lol/docs/open-data/api
- adsbdb : https://github.com/mrjackwills/adsbdb
- aviationweather.gov : https://aviationweather.gov/data/api/

**Stores et plateformes**
- Apple Review Guidelines : https://developer.apple.com/app-store/review/guidelines/
- Google Play FGS : https://support.google.com/googleplay/android-developer/answer/13392821
- Localisation précise : https://support.google.com/googleplay/android-developer/answer/17033915
- ActivityKit : https://developer.apple.com/documentation/activitykit

**Standards et calculs**
- IATA BCBP IG v7 : https://www.iata.org/contentassets/1dccc9ed041b4f3bbdcf8ee8682e75c4/2021_03_02-bcbp-implementation-guide-version-7-.pdf
- DESNZ 2026 : https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026
