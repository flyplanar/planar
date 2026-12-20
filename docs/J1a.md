# J1a — Spike dev build et ossature de l'app

## Contenu

- **Ossature** : onglets natifs (Vols, En vol, Carnet, Réglages), thème sombre par défaut via des tokens, FR/EN, réglages d'unités en `@expo/ui` (SwiftUI sur iOS, Compose sur Android).
- **Données embarquées** (`npm run data`) :
  - `airports.db` : OurAirports, ~6 300 aéroports, pistes avec seuils, recherche FTS5 ;
  - `world.pmtiles` : Protomaps zooms 0–5, ~15 Mo ;
  - polices Noto des libellés.
- **Écran En vol (spike)** :
  - carte MapLibre 100 % hors ligne, avec les pistes en dur dessinées à partir du zoom 8 ;
  - trace enregistrée et position courante ;
  - vitesse sol, route, altitude GNSS, pression et altitude cabine, précision.
- **Suivi en arrière-plan** :
  - tâche `expo-location` lancée par l'utilisateur au premier plan ;
  - iOS : When In Use + mode arrière-plan `location`, `ActivityType.Airborne` ;
  - Android : service de premier plan `location`, sans `ACCESS_BACKGROUND_LOCATION` ;
  - les points aberrants sont rejetés, les points valides sont enregistrés dans SQLite et la trace est restaurée à la relance.
- **Paquets purs testés** (`npm test`) : codec PMTiles v3 (`@planar/tiles`), géodésie et unités (`@planar/shared`), atmosphère standard et filtrage des points (`@planar/flight-engine`), stats ludiques (`@planar/stats`).

## Lancer

```bash
npm install
```

```bash
npm run data
```

`npm run data` télécharge OurAirports, l'extrait monde de Protomaps et les polices (~20 Mo au total). Les fichiers générés ne sont pas versionnés : il faut relancer la commande sur chaque clone.

```bash
cd apps/mobile && npx expo run:ios --device
```

```bash
cd apps/mobile && npx expo run:android --device
```

Expo Go ne suffit pas : MapLibre et la localisation en arrière-plan exigent un development build. Si `pod install` échoue avec `Unicode Normalization not appropriate for ASCII-8BIT`, exporte `LANG=en_US.UTF-8` avant de relancer.

### Installer sur iPhone sans le Mac (EAS, distribution interne)

Il faut un compte Apple Developer payant. Le profil `preview` produit une app autonome, sans serveur Metro. Les données hors ligne sont régénérées pendant le build par le hook `eas-build-post-install`.

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init                 # lie le projet à ton compte Expo (ajoute projectId à app.json)
npx eas-cli@latest device:create        # QR code à ouvrir sur l'iPhone : enregistre son UDID
npx eas-cli@latest build --profile preview --platform ios
```

À la fin, EAS donne un lien et un QR code : ouvre-le sur l'iPhone pour installer l'app. iOS demande le Mode développeur pour les apps en distribution interne.

### Tester le suivi
1. Onglet **En vol** → « Démarrer le suivi », puis accepter la localisation.
2. Verrouiller l'écran quelques minutes. Les points continuent d'arriver : indicateur bleu sur iOS, notification sur Android.
3. Rouvrir l'app : la trace est toujours là. « Arrêter le suivi » la clôt.

Sur simulateur iOS : *Features → Location → Freeway Drive* (ou un GPX) simule le déplacement. Il n'y a pas de baromètre en simulateur.

## Limites connues (prévues aux jalons suivants)

- **Carte limitée au zoom 5**, sur-zoomée au-delà. Le corridor détaillé par vol et le plan des aéroports arrivent en J1b/J1c. Pas encore de sprite : les icônes de POI sont retirées du style.
- **Polices** : latin, grec et cyrillique seulement. Les libellés dans d'autres écritures (CJK, arabe…) ne s'affichent pas.
- **Baromètre Android écran éteint** : `expo-sensors` coupe ses écouteurs en arrière-plan. La pression n'est donc enregistrée qu'écran allumé sur Android. Le module natif dans le service de premier plan est prévu en J2.
- **Pas encore de fusion de capteurs, d'estime, de phases ni d'échantillonnage adaptatif** : tout cela est en J2. Le GPS tourne à 1 Hz en continu.
- **Force-quit** : si l'utilisateur ferme l'app de force, le suivi s'arrête (limite OS). La trace est close à la relance suivante.
- **`npm run data` en CI/EAS** : la publication des données sur GitHub Releases et leur téléchargement au build arrivent en J1b.
- **Non vérifié sur appareil réel** : rendu PMTiles et glyphes `file://` de MapLibre, suivi en arrière-plan prolongé, consommation batterie. À tester sur tes iPhone et Android.
