# Avancement

> La liste à jour des fonctionnalités est dans [`fonctionnalites.md`](fonctionnalites.md). Cette page suit les jalons, mis à jour le 2026-12-21. Le détail de chaque jalon est dans `docs/J*.md`. Le plan complet est dans `docs/J0-cadrage.md` §4.

| Jalon | État | Contenu livré |
|---|---|---|
| **J0** Cadrage | ✅ | Monorepo, modèle de données, géodésie, stats, CI |
| **J1a** Spike | ✅ | Onglets natifs, thème, FR/EN, aéroports et pistes embarqués, carte monde z0–5 hors ligne, suivi en arrière-plan, baromètre |
| **J1b** Données | ✅ | Workflow mensuel → GitHub Releases (monde z6, z9, z10 ouest/est, lieux Natural Earth et GeoNames) et manifeste vérifié ; plans d'aéroport OSM par vol avec serveur Overpass configurable ; POI des tuiles Protomaps, villes, lacs nommés et points d’altitude hors ligne filtrés par corridor, avec côté gauche/droite, pays et fuseaux IANA hors ligne ; crédits dans l’app. |
| **J1c** Préparation | ✅ | Ajout manuel d'un vol, orthodromie, distance et durée estimée, packs hors ligne (monde + corridor extrait sur le téléphone, plafonné à 64 Mio, réduit automatiquement), relief Terrarium z8 hors ligne, élévation bilinéaire et AGL avec contrôle de référentiel vertical, packs POI filtrés par trajet, « Prêt pour le vol ✅ », gestion des cartes et de la source des données. |
| **J1d** En vol | ✅ | Carte à 3 sources (monde, corridor, plans d'aéroport), route, distance restante, ETA, alerte hors route ; vue PFD façon Airbus/Boeing (horizon artificiel estimé depuis la trajectoire, rubans vitesse et altitude, variomètre, cap, bandeau de modes), RA estimé sous 2 500 ft AGL avec accent visuel près du sol, AGL compact dans la vue Carte, noms des lieux sur la carte et liste des lieux proches du trajet (gauche, droite, à la verticale) ; unités kt / ft / ft/min par défaut. L’AGL n’est affiché que si Expo Location donne la hauteur MSL compatible. |
| **J1e** Simulation | ✅ | Vol simulé le long de la route (×1, ×10, ×60) dans le vrai pipeline ; enregistreur local des relevés GNSS et barométriques, export et rejeu à vitesse accélérée. *Reste : traces de test réelles* |
| **J2** Moteur | 🟡 | Filtre de Kalman GNSS (position, vitesse et altitude) avec pression cabine comme indice de variation verticale, réinitialisation sur données cohérentes et reprise de l'état après redémarrage ; détection des phases, vitesse verticale et estime avec cercle d'incertitude. Module Expo local `planar-sensors` ajouté : pression, altitude absolue Core Motion, statut GNSS Android ; PFD enrichi avec le nombre de satellites. Échantillons batterie locaux et estimation %/h dans la trace. *Reste : compilation et contrôle sur appareil du baromètre en arrière-plan, des capteurs GNSS et de la batterie ; échantillonnage adaptatif* |
| **J3** Vols à venir | ✅ | Trajet habituel depuis le numéro de vol (adsbdb, gratuit sans clé), scan de carte d'embarquement (caméra, image, pass Wallet `.pkpass`, format IATA BCBP), préparation automatique des cartes à l'ajout et en arrière-plan (option Wi-Fi uniquement), statut du jour avec AeroDataBox, FlightAware, AirLabs ou instance, heure prévue, retard, terminal, porte, tapis et avion avec attribution. METAR/TAF d’AviationWeather.gov décodés en FR/EN pour le départ et l’arrivée, présentés en accordéon, et position de l’avion entrant par immatriculation via adsb.lol (sauf avec FlightAware). L’instance auto-hébergée Docker avec push Expo est connectable depuis les réglages, avec suivi des vols à l’ajout et suppression de surveillance à l’effacement. |
| **J4** Notifications | 🟡 | Rappels locaux la veille (19 h) et le matin du vol (7 h), qui disent si les cartes sont prêtes ; un appui ouvre le vol. Widget iOS « Prochain vol » (petit, moyen, écran verrouillé) et widget Android (instantané, actualisé par l’app ou la tâche de fond optionnelle selon WorkManager) ; Live Activity iOS du vol suivi (écran verrouillé, Dynamic Island : phase, progression, ETA, distance restante). Sur Android, notification persistante mise à jour à chaque changement de phase ou toutes les 15 s au plus, avec phase, distance restante et ETA. Push de changements de porte, terminal, retard et statut via l’instance auto-hébergée. *Reste : vérifier notifications et widget sur émulateur ou appareil.* |
| **J5** Carnet | ✅ | Carnet des traces et vols importés, carte et globe orthographique Skia hors ligne avec routes enregistrées et orthodromies importées, statistiques de compagnies, types d’avion, départs de nuit, pays survolés et visités, vol le plus court/long et aéroport favori ; détail de trace avec pays traversés et fuseaux IANA hors ligne. Natural Earth 1:110m embarqué (domaine public) et recherche IANA hors ligne CC0. Import local myFlightradar24, OpenFlights et App in the Air `data.txt` ; import/export GPX et KML, CSV Planar/ForeFlight, 15 badges datés, récap annuel partageable en texte et en PNG Skia. Détails et limites : [`docs/carnet-imports-stats.md`](carnet-imports-stats.md). |
| **J6** Finitions | 🟡 | Refonte visuelle de tous les écrans ; écrans Crédits et licences et Données et confidentialité, avec sources, permissions, échanges réseau et durées de conservation ; texte jusqu’à 200 %, boutons à état accessible, contrastes des dégradés et statuts éclaircis, Carnet virtualisé, index SQLite et cache GeoJSON ; contrôle de parité FR/EN en CI et flows Maestro pour ajout, simulation et Carnet ; icônes Planar, profils EAS `preview`/`production`, fiches stores FR/EN, brouillon bilingue de politique et documentation des fonctionnalités. Détails : [`docs/accessibilite-et-maestro.md`](accessibilite-et-maestro.md), [`docs/store-listings.md`](store-listings.md), [`docs/privacy-policy.md`](privacy-policy.md). *Reste : vérification VoiceOver/TalkBack et Dynamic Type sur appareil, exécution Maestro, publication de la politique, validation des déclarations App Store/Play, captures réelles et relecture visuelle iOS/Android en mode sombre et anglais* |

## Revues de code

Deux revues de code avec vérification adverse de chaque point (décembre 2026). La première, sur J1b → J5, a confirmé 27 problèmes, tous corrigés. Les principaux :
- détection des phases (atterrissage jamais vu à une arrivée plus haute que le départ, trace démarrée en vol) ;
- courses à l'arrêt du suivi ;
- téléchargement monde partagé entre vols ;
- textes de réglages manquants ;
- progression bloquée au-dessus des océans.

## Modules natifs ajoutés depuis le dernier build de développement

`expo-sharing`, `expo-notifications`, `expo-background-task`, `expo-network`, `expo-camera`, `expo-image-picker`, `expo-secure-store`, `expo-widgets` (nouvelle extension iOS et App Group `group.fr.metrixmedia.planar` à créer dans le compte Apple), `@shopify/react-native-skia` (globe du Carnet), modules locaux `planar-sensors` et `background-refresh` : il faut un nouveau build de développement (`eas build --profile development`) pour les clients personnalisés.

## À vérifier sur appareil

Rien de ce qui suit n'a encore été testé sur un vrai téléphone :
- le rendu MapLibre des PMTiles locaux ;
- le suivi en arrière-plan prolongé ;
- l'extraction du corridor par requêtes Range sur le réseau mobile ;
- les redirections de GitHub Releases ;
- le rendu et la rotation du nouveau globe Skia ;
- la mise à jour des vols en arrière-plan sur iOS (impossible à essayer dans le simulateur) ;
- FlightAware avec une vraie clé, dont le total de `/account/usage` ;
- la notification d’un vol annulé ;
- les widgets d’écran verrouillé ;
- le vol précédent de l’avion et le vrai tracé d’un vol terminé, sur un vol réel.

**Données publiques** : le code reste privé, mais les releases de données sont publiées dans le dépôt public [`flyplanar/data`](https://github.com/flyplanar/data), que l'app lit sans authentification. Le workflow mensuel y publie avec le secret `DATA_RELEASE_TOKEN` (token à droits limités au dépôt de données).
