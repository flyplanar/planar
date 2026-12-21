# Avancement

> Mis à jour le 2026-12-21. Le détail de chaque jalon est dans `docs/J*.md`. Le plan complet est dans `docs/J0-cadrage.md` §4.

| Jalon | État | Contenu livré |
|---|---|---|
| **J0** Cadrage | ✅ | Monorepo, modèle de données, géodésie, stats, CI |
| **J1a** Spike | ✅ | Onglets natifs, thème, FR/EN, aéroports et pistes embarqués, carte monde z0–5 hors ligne, suivi en arrière-plan, baromètre |
| **J1b** Données | ✅ | Workflow mensuel → GitHub Releases (monde z6, z9, z10 ouest/est) et manifeste vérifié ; plans d'aéroport OSM par vol avec serveur Overpass configurable ; POI des tuiles Protomaps rendus par marqueurs visibles et noms hors ligne. *Reste : jeux de données POI Natural Earth et GeoNames* |
| **J1c** Préparation | ✅ | Ajout manuel d'un vol, orthodromie, distance et durée estimée, packs hors ligne (monde + corridor extrait sur le téléphone, plafonné à 64 Mio, réduit automatiquement), « Prêt pour le vol ✅ », gestion des cartes et de la source des données. *Reste : relief (AGL)* |
| **J1d** En vol | ✅ | Carte à 3 sources (monde, corridor, plans d'aéroport), route, distance restante, ETA, alerte hors route ; vue PFD façon Airbus/Boeing (horizon artificiel estimé depuis la trajectoire, rubans vitesse et altitude, variomètre, cap, bandeau de modes), unités kt / ft / ft/min par défaut |
| **J1e** Simulation | ✅ | Vol simulé le long de la route (×1, ×10, ×60) dans le vrai pipeline ; enregistreur local des relevés GNSS et barométriques, export et rejeu à vitesse accélérée. *Reste : traces de test réelles* |
| **J2** Moteur | 🟡 | Filtre de Kalman GNSS (position, vitesse et altitude) avec pression cabine comme indice de variation verticale, réinitialisation sur données cohérentes et reprise de l'état après redémarrage ; détection des phases, vitesse verticale et estime avec cercle d'incertitude. *Reste : module natif `planar-sensors` (baromètre écran éteint sur Android), échantillonnage adaptatif* |
| **J3** Vols à venir | 🟡 | Trajet habituel depuis le numéro de vol (adsbdb, gratuit sans clé), scan de carte d'embarquement (caméra, image, pass Wallet `.pkpass`, format IATA BCBP), préparation automatique des cartes à l'ajout et en arrière-plan (option Wi-Fi uniquement), statut du jour avec ta propre clé AeroDataBox (RapidAPI, API.Market ou directe), FlightAware AeroAPI (offre Personal) ou AirLabs, au choix, chaque clé dans le trousseau et cache 7 jours max : heure prévue, retard, terminal, porte, tapis, avion, avec l’attribution du fournisseur. *Reste : instance Docker (en cours)* |
| **J4** Notifications | 🟡 | Rappels locaux la veille (19 h) et le matin du vol (7 h), qui disent si les cartes sont prêtes ; un appui ouvre le vol. Widget iOS « Prochain vol » (petit, moyen, écran verrouillé) et widget Android (instantané, actualisé par l’app ou la tâche de fond optionnelle selon l’ordonnanceur système) ; Live Activity iOS du vol suivi (écran verrouillé, Dynamic Island : phase, progression, ETA, distance restante). *Reste : push de changements (porte, retard)* |
| **J5** Carnet | 🟡 | Carnet des traces, carte de tous les vols réels et de leurs aéroports, stats classiques et ludiques (tour de la Terre, Lune, dilatation du temps), import/export GPX et KML, import CSV Planar et ForeFlight, export CSV, 15 badges datés avec progression, récap annuel partageable en fichier texte (vols, distance, temps en l'air, aéroports, trajet favori, vol le plus long). *Reste : imports CSV propres aux autres apps* |
| **J6** Finitions | 🟡 | Écrans Crédits et licences et Données et confidentialité, avec les sources, permissions, échanges réseau et durées de conservation. *Reste : POI, accessibilité, fiches stores, politique de confidentialité publiée, déclarations Play* |

## Revues de code

Deux revues multi-agents avec vérification adverse de chaque point (décembre 2026). La première, sur J1b → J5, a confirmé 27 problèmes, tous corrigés. Les principaux :
- détection des phases (atterrissage jamais vu à une arrivée plus haute que le départ, trace démarrée en vol) ;
- courses à l'arrêt du suivi ;
- téléchargement monde partagé entre vols ;
- textes de réglages manquants ;
- progression bloquée au-dessus des océans.

## Modules natifs ajoutés depuis le dernier build de développement

`expo-sharing`, `expo-notifications`, `expo-background-task`, `expo-network`, `expo-camera`, `expo-image-picker`, `expo-secure-store`, `expo-widgets` (nouvelle extension iOS et App Group `group.fr.metrixmedia.planar` à créer dans le compte Apple) : il faut un nouveau build (`eas build --profile development`).

## À vérifier sur appareil

Rien de ce qui suit n'a encore été testé sur un vrai téléphone :
- le rendu MapLibre des PMTiles locaux ;
- le suivi en arrière-plan prolongé ;
- l'extraction du corridor par requêtes Range sur le réseau mobile ;
- les redirections de GitHub Releases.

**Le dépôt est privé** : l'app ne peut donc pas télécharger les releases de données. Il faut un dépôt public, une copie publique des données ou un CDN, à régler dans *Réglages → Cartes hors ligne → Source des données*.
