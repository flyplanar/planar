# Backlog

> Liste de travail ordonnée (décembre 2026). Chaque lot se termine par des commits conventionnels en anglais, `npm run typecheck`, `npm test` et `npx expo lint` verts, et une mise à jour de `docs/avancement.md`. Le cadrage reste `docs/J0-cadrage.md` : gratuit, open source, hors ligne d'abord, BYOK ou instance auto-hébergée.

## Règles communes

- Respecter `AGENTS.md` : docs Expo SDK 58 versionnées, `npx expo install` pour toute dépendance, rien à la main dans `ios/` et `android/`.
- Aucune nouvelle dépendance native, **sauf `@shopify/react-native-skia`** si le lot 1 la retient. Toute autre dépendance native doit être justifiée dans le rapport.
- Textes FR (tutoiement, apostrophe typographique ’) et EN avec des clés identiques dans `fr.ts` et `en.ts`. Pas de `ns` comme variable d'interpolation.
- Identité visuelle Planar (`theme/brand.ts`) : couleurs vives et dégradés maison. **Jamais** de copie d'une autre app (mises en page, formes de badges, concept « passeport », bandes MRZ, thème violet), ni de logos de compagnies.
- Chaque source de données : licence vérifiée sur la page officielle, attribution dans l'écran Crédits et dans `docs/`.
- Pas de mention d'un assistant ou d'un agent dans le code, les commits ou la doc. Pas de fichiers `AGENTS.md` ou `CLAUDE.md` nouveaux.

## 1. Globe 3D du Carnet (priorité haute)

Le Carnet doit montrer tous les vols réels et leurs tracés sur un globe 3D, avec les statistiques de l'année.

1. **Vérifier Apple Maps / Google Maps** et écrire `docs/decision-globe.md` :
   - MapKit (iOS) via `expo-maps` SDK 58 : vue globe, polylignes géodésiques, conditions d'utilisation (Apple Developer Program License Agreement, MapKit), attribution, mise en cache interdite ou non.
   - Android : `expo-maps` utilise Google Maps. Vérifier si le SDK Android montre un globe, s'il exige une clé et un compte de facturation, et s'il est compatible avec un dépôt open source (clé dans l'app). Vérifier qu'Apple Maps n'existe pas en natif sur Android (MapKit JS en WebView : jeton, quotas, conditions).
   - Confronter au cahier des charges : gratuit, open source, mêmes fonctions iOS et Android, pas de compte payant obligatoire.
2. **Si ce n'est pas compatible** (le plus probable), faire le globe avec **Skia** :
   - `npx expo install @shopify/react-native-skia`.
   - Projection orthographique, continents tirés de Natural Earth 110 m (domaine public), simplifiés et embarqués en JSON compact.
   - Arcs orthodromiques de tous les vols réels, aux couleurs `routeColor`, et points des aéroports.
   - Rotation au doigt avec inertie (Gesture Handler et Reanimated, déjà installés) et rotation lente au repos.
   - Halo d'atmosphère, mode clair et sombre, couleurs Planar.
   - Composant `components/logbook/globe.tsx` en haut du Carnet. Statistiques de l'année par-dessus ou en dessous (vols, distance, temps, aéroports, pays), filtrables par année.
   - L'écran `logbook/map.tsx` peut aussi passer sur le globe, avec un appui sur un arc qui ouvre la trace.
   - Signaler dans `docs/avancement.md` qu'il faut un nouveau build de dev.
3. **Si c'est compatible**, implémenter avec `expo-maps` en gardant MapLibre pour tout le hors ligne en vol.

## 2. Relier l'app à l'instance auto-hébergée (J3 / J4)

Le serveur `apps/backend` existe : `GET /v1/flights/{number}/{date}`, `POST /v1/watches` et `DELETE /v1/watches/{id}` avec Expo Push.

- Réglages → Statut des vols : un fournisseur « Mon instance Planar » avec l'URL HTTPS et le jeton dans `expo-secure-store`, et un bouton qui teste `/health` puis un appel authentifié.
- Fournisseur `instance` dans `packages/shared` (`fetchFlightStatus`), avec l'attribution AeroDataBox transmise par l'instance.
- À l'ajout d'un vol avec numéro, si une instance est configurée :
  - demander la permission de notification ;
  - récupérer le jeton Expo (`getExpoPushTokenAsync` avec le `projectId` EAS de `app.json`) ;
  - enregistrer une surveillance, et la supprimer à la suppression du vol.
- Notification reçue : ouvrir la fiche du vol, rafraîchir le statut stocké et le widget.
- Tests des fonctions pures. Ajouter une section dans `apps/backend/README.md` sur la configuration côté app.

## 3. Relief et AGL dans l'interface

Ce lot suit le relief et l'AGL déjà livrés dans `feat/j1c-relief`. L’AGL compact en vue Carte et le radioaltimètre PFD sous 2 500 ft sont livrés.

- Fiche vol : l’état « Prêt pour le vol ✅ » inclut le pack relief.

## 4. POI hors ligne : « Ce que tu survoles » (J1b)

- **Livré** : villes Natural Earth + GeoNames, lacs nommés, points d’altitude et frontières de pays Natural Earth dans le générateur `pois.db`; la vue Carte filtre le corridor et montre les lieux proches et leurs côtés. Les données Natural Earth et GeoNames sont créditées dans l’app.
- Reste : les résumés Wikipedia du cadrage.

## 5. Module natif `planar-sensors` (J2)

- Module Expo local dans `modules/planar-sensors` :
  - Android : baromètre en arrière-plan dans le service de premier plan de localisation, et `GnssStatus` (nombre de satellites, C/N0) ;
  - iOS : `CMAltimeter` (pression relative et absolue).
- L'intégrer dans `tracking/barometer.ts` en gardant `expo-sensors` en repli.
- Afficher la qualité GNSS (satellites) dans le PFD.
- Mesure de batterie : journal de consommation par heure de suivi, montré dans la trace.

## 6. Statistiques et partage (J5)

- Géométries de frontières Natural Earth 1:110m et intersections pures avec le tracé livrées. Le détail d’une trace affiche maintenant les pays traversés et les identifiants IANA des fuseaux traversés, calculés hors ligne à partir de frontières généralisées timezone-boundary-builder 2026f sous ODbL 1.0. Voir [la note sur les fuseaux hors ligne](timezones-offline.md).
- Reste : relier les pays/fuseaux au récap annuel, compagnies, types d'avion, vols de nuit (calcul solaire NOAA déjà prévu dans `packages/stats`), vol le plus court ou le plus long, aéroport favori.
- Récap annuel partageable en **image** (instantané Skia si le lot 1 l'ajoute, sinon un vrai rendu de vue), en plus du texte.
- Imports CSV d'autres apps à partir de formats documentés : export « My Flights » de Flightradar24, OpenFlights, App in the Air. Une fixture et un test par format. Gérer les fuseaux et les unités.

## 7. Météo et avion entrant (J3)

- **Livré** : METAR et TAF de l’API Aviation Weather Center (sans clé, User-Agent dédié, cache mémoire de 5 min) pour le départ et l’arrivée sur la fiche vol, décodés en langage clair FR/EN et crédités dans l’app.
- « Où est mon avion ? » avant le vol avec adsb.lol (ODbL, attribution) : position de l'avion entrant quand l'immatriculation est connue par le statut. Pas de fusion avec les données FlightAware (contrainte de licence).

## 8. Android au niveau d'iOS (J4)

- Notification de suivi Android enrichie : style « live update » ou progression d'Android 16 si l'API est disponible via Expo, sinon une notification de premier plan mise à jour (phase, ETA, distance restante).
- Vérifier le widget Android avec l'actualisation en arrière-plan sur un émulateur, s'il est disponible.

## 9. Accessibilité et qualité (J6)

- Audit VoiceOver et TalkBack de chaque écran : libellés, rôles, ordre, grands textes (Dynamic Type à 200 %), contrastes (WCAG AA sur les dégradés).
- Vérification de la parité des clés FR/EN ajoutée à la CI (script Node dans `tools/`).
- Performance : listes virtualisées dans le Carnet, index SQLite sur les requêtes fréquentes, mémoïsation des GeoJSON.
- Tests E2E Maestro des parcours principaux (ajout de vol, simulation, carnet), lancés à la main et documentés.

## 10. Préparation des stores (J6)

- Icône d'app et écran de lancement aux couleurs Planar, via la config `app.json` et les assets.
- Fiches App Store et Play en FR et EN : textes, mots-clés, captures (scénario de captures en simulation).
- Politique de confidentialité publiée (page statique dans `docs/` pour GitHub Pages) reprenant l'écran « Données et confidentialité ».
- Déclarations « Data safety » (Play) et « App Privacy » (Apple), cohérentes avec le code.
- Profils EAS `preview` et `production`, sans secrets dans le dépôt.

## 11. Finitions continues

- Relire chaque écran en mode sombre et en anglais.
- Mettre à jour `README.md` (captures, fonctionnalités, instance auto-hébergée) et `docs/avancement.md`.
