# Fonctionnalités de Planar

La liste de tout ce que fait Planar, de ce qui est en cours et de ce qui est prévu. Mise à jour le 27 décembre 2026.

**Règle : une fonctionnalité demandée, ajoutée, changée ou retirée est notée ici, dans le même commit que le code.**

- Demandée : une ligne dans [En cours et à faire](#en-cours-et-à-faire).
- Livrée (commitée) : la ligne passe dans la partie de l’app concernée, avec sa date.
- Retirée ou abandonnée : une ligne dans [Retiré ou écarté](#retiré-ou-écarté), avec la raison.

« Livré » veut dire que le code est commité, pas qu’il a été essayé sur un vrai téléphone. Ce qui reste à vérifier sur appareil est dans [avancement.md](avancement.md).

## En cours et à faire

Demandé le 27 décembre 2026, sur la branche `feat/friends-tab-live-flights`. 🚧 = code commencé, 📝 = pas commencé.

| | Fonctionnalité | Où ça en est |
|---|---|---|
| 🚧 | **Mise à jour des vols à l’ouverture**, les miens et ceux des amis, selon la source. Avec les deux clés : FlightAware à un jour près, AeroDataBox au-delà. Avec une seule : plus le vol approche, plus on actualise. | Règles et tests commités, branchement dans l’app en cours |
| 🚧 | **Vols annulés** : notification, vol toujours affiché, mais absent du Carnet | Code en cours |
| 🚧 | **Vols terminés** : horaires réels, avion et vrai tracé récupérés après l’arrivée | Code en cours |
| 🚧 | **Rattrapage des anciens vols** déjà ajoutés, aussi loin que le fournisseur le permet, puis sauvegarde sur l’instance | Code en cours, réglage à ajouter |
| 🚧 | **Temps perdu en retards** et part de vols à l’heure dans les statistiques | Code en cours |
| 🚧 | **Vol précédent de l’avion** dans la fiche : où il est, et pourquoi le mien est en retard | Code en cours |
| 🚧 | **Trouver le numéro d’un vol** à partir du départ, de l’arrivée et de la date, avec un bouton « Suivant » | Recherche et tests commités, écran à faire |
| 📝 | **Mise à jour en arrière-plan** des vols du jour, pour le widget et la Dynamic Island | À faire |
| 📝 | **Live Activity avant le départ**, inspirée de Flighty sans la copier | À faire |
| 📝 | **Widgets d’écran verrouillé** : ajouter le format rond (le rectangle et la ligne existent) | À faire |
| 📝 | **Consommation des API** : montrer ce qui a été dépensé et bloquer les requêtes une fois le quota dépassé | Tarifs et quotas étudiés |

## Onglet Vols

- Liste des vols sur une carte, avec un panneau qui se glisse par-dessus (21 déc.)
- Toucher un vol garde la carte, cadre son trajet et ouvre sa fiche dans un panneau (22 déc.)
- Section « En cours » : les vols en l’air ou atterris depuis moins d’une heure (21 déc.)
- Correspondances reliées, avec le temps au sol et une alerte si elle est courte (21 déc.)
- Logos des compagnies, disponibles hors ligne, et numéros de vol IATA ; les logos se désactivent (21 déc.)

### Ajouter un vol

- À la main : numéro, date, départ, arrivée, siège ; recherche d’aéroport hors ligne (20 déc.)
- Trajet habituel trouvé à partir du numéro de vol, avec adsbdb, sans clé (20 déc.)
- Carte d’embarquement : appareil photo, image ou pass Wallet (20 déc.)
- Sans numéro : recherche du vol par trajet et date chez son fournisseur (27 déc.)

### Fiche d’un vol

- Statut : horaires, retard, porte, terminal, tapis à bagages, avion (20 déc.)
- Fournisseur au choix : AeroDataBox, FlightAware, AirLabs ou son instance Planar (21 déc.)
- Horaires publiés de FlightAware pour les vols à plus de deux jours (25 déc.)
- Météo des deux aéroports, METAR et TAF traduits en langage clair (21 déc.)
- Position de l’avion qui arrive, avec adsb.lol, sauf avec FlightAware dont les conditions l’interdisent (21 déc.)
- Position ADS-B en direct du vol en cours, comparée au GPS du téléphone (21 déc.)
- Actualisation à l’ouverture et en arrière-plan, plus fréquente près du départ, avec FlightAware pour les vols proches et AeroDataBox pour les autres (27 déc.)
- Vol annulé : notification, vol montré mais absent du carnet (27 déc.)
- Vol précédent de l’avion, sa carte et le retard qu’il explique (27 déc.)
- Vol terminé : horaires réels, temps perdu, avion et trace, aussi pour les vols passés (27 déc.)
- Consommation des API dans le mois, avec blocage à la limite choisie (27 déc.) ; détails dans [`vols-en-direct.md`](vols-en-direct.md)
- Photo de l’avion, avec Planespotters.net, après accord (22 déc.)
- Vol visible par les amis ou gardé privé (22 déc.)

### Préparation hors ligne

- Carte du monde et carte détaillée du trajet, 64 Mio au plus par fichier (20 déc.)
- Relief, lieux survolés et plans des aéroports (20 et 21 déc.)
- Téléchargement automatique à l’ajout puis en arrière-plan, avec une option « Wi-Fi uniquement » (20 déc.)

## Onglet En vol

- Suivi par le GPS du téléphone, sans réseau et écran éteint (20 déc.)
- Vue Carte : avion, trajet, distance restante, arrivée estimée, alerte hors route ; le zoom suit le vol (20 et 22 déc.)
- Vue PFD : horizon artificiel, vitesse, altitude, cap, vitesse verticale (21 déc.)
- Phases du vol détectées, du roulage à l’atterrissage (20 déc.)
- Position estimée, avec son incertitude, quand le GPS se perd (20 déc.)
- Hauteur au-dessus du sol et altitude cabine (20 et 21 déc.)
- « Ce que tu survoles » : lieux proches, à gauche, à droite ou à la verticale (21 déc.)
- Suivi économe en batterie, en croisière et au parking (21 déc.)
- Module natif pour la pression, les satellites et la batterie (21 déc.)
- Prochain vol affiché quand rien n’est suivi (21 déc.)
- Relevés bruts à exporter ou à rejouer en accéléré (21 déc.)
- Simulation d’un vol, dans les versions de développement et de test, jamais en production (20 déc.)

## Onglet Amis

- Onglet à part, avec la carte et le panneau des vols des amis (27 déc.)
- Partage sans compte : un lien par ami, à usage unique, valable 7 jours (22 déc.)
- Vols chiffrés sur le téléphone ; le relais ne peut pas les lire (22 déc.)
- Chacun peut couper le partage, et les vols de l’ami sont alors effacés (22 déc.)
- Adresse du relais modifiable (22 déc.)
- Bouton « Ouvrir dans Planar » sur la page d’invitation (26 déc.)

Détails : [vols-entre-amis.md](vols-entre-amis.md).

## Onglet Carnet

- Tous les vols passés, avec ou sans tracé (20 et 21 déc.)
- Globe hors ligne à faire tourner (21 déc.) ; le toucher ouvre la carte des vols (27 déc.)
- Carte des vols : toucher un trajet ouvre le vol ou son tracé (21 déc.)
- Statistiques par année : distance, temps en l’air, aéroports, pays, compagnies, types d’avion, départs de nuit, vol le plus long et le plus court (20 et 21 déc.)
- « En perspective » : tours de la Terre, chemin vers la Lune, altitude en Everest, dilatation du temps (20 et 21 déc.)
- 15 badges datés (20 déc.)
- Bilan de l’année à partager, en texte ou en image (20 et 21 déc.)
- Détail d’un tracé : pays et fuseaux traversés, CO₂e estimé, jour, crépuscule et nuit, batterie (21 déc.)
- Export d’un tracé en GPX, KML ou CSV (20 et 21 déc.)
- Import d’un tracé en GPX, KML ou CSV, de Planar ou de ForeFlight (20 et 21 déc.)

Détails : [carnet-imports-stats.md](carnet-imports-stats.md).

## Onglet Réglages

- Import de vols : Flighty (21 déc.), AirTrail (22 déc.), myFlightradar24, OpenFlights et App in the Air (21 déc.)
- Mes données : tout exporter en JSON, ou effacer les cartes, les vols ou tout (22 déc.)
- Unités : nœuds, pieds et ft/min par défaut (21 déc.)
- Cartes hors ligne : liste, espace utilisé, suppression, source des données et serveur Overpass modifiables (20 et 21 déc.)
- Crédits et licences, données et confidentialité, nous écrire (21 et 22 déc.)

### Instance Planar

- Page « tour de contrôle » : état du serveur, temps de réponse, sauvegarde, espace utilisé (22 déc.)
- Connexion par le navigateur ou avec un jeton (22 déc.)
- Sauvegarde automatique des vols et des tracés, et récupération sur un nouveau téléphone (22 déc.)
- Statut des vols et notifications de changement par l’instance (21 déc.)
- HTTP ou certificat maison acceptés, après un avertissement (22 déc.)

## Hors de l’app

- Rappels la veille et le matin du vol, qui disent si les cartes sont prêtes (20 déc.)
- iOS, widget « Prochain vol » : petit, moyen et écran verrouillé (20 déc.), redessiné autour de la compagnie (22 déc.)
- iOS, Live Activity et Dynamic Island pendant le suivi (20 déc.), redessinées autour du temps restant (22 déc.)
- Android, widget « Prochain vol » et notification de progression du vol (21 déc.)

## Dans toute l’app

- Introduction racontée comme un vol, à revoir depuis les Réglages (22 déc.)
- Français et anglais, thèmes clair et sombre (20 déc.)
- Textes agrandis jusqu’à 200 % et libellés pour les lecteurs d’écran (21 déc.)
- Couleurs Planar sur toutes les cartes (22 déc.)
- Un écran en erreur n’arrête plus l’app, et le dernier plantage est gardé sur le téléphone (22 déc.)

## Les autres dépôts

- **[backend](https://github.com/flyplanar/backend)**, l’instance à héberger soi-même :
  - comptes, téléphones reliés et connexion OpenID Connect (22 déc.)
  - sauvegarde avec corbeille et quotas (22 déc.)
  - Carnet sur le web, avec globe et statistiques, et import de vols (22 déc.)
  - HTTPS réglable depuis l’interface (22 déc.)
  - statut par AeroDataBox, FlightAware et AirLabs (22 déc.), interrogés l’un après l’autre (25 déc.)
- **relay** : le relais des vols entre amis (22 déc.)
- **landing** : le site [flyplanar.app](https://flyplanar.app), en français et en anglais, avec les pages de confidentialité et d’aide (23 déc.)
- **[data](https://github.com/flyplanar/data)** : les données hors ligne, publiées chaque mois (20 déc.)

## Retiré ou écarté

- Toucher une route sur le globe pour l’ouvrir : remplacé par l’ouverture de la carte des vols (27 déc.)
- Vols des amis dans l’onglet Vols : déplacés dans leur propre onglet (27 déc.)
- Résumés Wikipédia des lieux survolés : retirés du plan (22 déc.)
- Globe avec Apple Maps ou Google Maps : remplacé par un globe maison, voir [decision-globe.md](decision-globe.md) (21 déc.)
