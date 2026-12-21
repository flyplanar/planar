# Statistiques et imports du Carnet

## Données géographiques

Les contours nationaux viennent de Natural Earth 1:110m Admin 0 Countries. Le jeu est dans le domaine public et indique des frontières de facto. Les géométries sont quantifiées puis simplifiées pour tenir dans le bundle de l’application ; quelques petites îles peuvent ne pas être représentées. Sources : [Natural Earth – pays 1:110m](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/) et [conditions d’utilisation](https://www.naturalearthdata.com/about/terms-of-use/).

Les fuseaux sont cherchés hors ligne avec `@photostructure/tz-lookup` 11.8.0, sous licence CC0. Sa base provient de timezone-boundary-builder et vise une petite taille : les zones proches d’une frontière et les lieux inhabités sont approximatifs. Les calculs d’heure locale utilisent les règles IANA disponibles dans `Intl.DateTimeFormat`.

La fiche d’une trace liste aussi les fuseaux horaires traversés, dans l’ordre de première rencontre, avec la même méthode : trace simplifiée à 0,1°, puis un échantillon tous les 25 km recherché dans `tz-lookup`. Au-dessus des océans, la bibliothèque renvoie les zones nautiques `Etc/GMT±N`, dont le signe POSIX est inversé par rapport à la convention est/ouest. Ce résultat est une statistique de carnet, pas une donnée de navigation.

Les « pays survolés » sont obtenus en simplifiant les traces GNSS à 0,1° puis en échantillonnant tous les 25 km. Pour un vol importé sans trace, le calcul suit l’orthodromie entre les deux aéroports. « Pays visités » compte seulement les pays des aéroports de départ et d’arrivée. La représentation ne tient pas compte des frontières maritimes. La fiche d’une trace affiche ces pays avec leur drapeau, et leur nom dans la langue de l’appareil quand le moteur JavaScript fournit `Intl.DisplayNames` ; sinon, le nom anglais de Natural Earth.

Un départ de nuit est un départ entre 22 h et 4 h 59, heure locale de l’aéroport d’origine. Un import sans heure connue ne compte pas comme départ de nuit.

## Imports de carnets

Les fichiers sont lus localement et ne sont pas envoyés à un service. Les lignes aux aéroports inconnus sont ignorées ; une réimportation identique est dédupliquée.

- **myFlightradar24** : CSV exporté depuis les réglages. L’aide officielle exige une date `YYYY-MM-DD`, un départ et une arrivée et recommande d’exporter un fichier exemple pour voir les en-têtes courants. Les en-têtes reconnus sont tolérants aux variantes ; les heures séparées sont interprétées dans les fuseaux des aéroports. [FAQ officielle](https://my.flightradar24.com/about/faq), [aide officielle d’import CSV](https://support.fr24.com/support/solutions/articles/3000115530--can-i-upload-flights-via-csv-).
- **OpenFlights** : format CSV natif conforme à RFC 4180. La durée `HH:MM` est convertie en minutes. Une date seule garde l’année civile indiquée par le fichier ; un éventuel horaire de départ est local à l’aéroport d’origine. [Format officiel révision 0.41](https://github.com/jpatokal/openflights/blob/master/help/csv.php).
- **App in the Air** : son export était un fichier texte `data.txt` à séparateurs point-virgule, et non un CSV tabulaire. Le service étant fermé, l’import s’appuie sur les positions de champs documentées par un convertisseur communautaire, puis lit les horodatages UTC pour la durée et les heures locales pour la zone de départ. Le format historique peut varier selon la version de l’export ; une ligne non reconnue est ignorée. [Description d’import et du fichier texte](https://github.com/johanohly/AirTrail/blob/main/docs/content/docs/features/import.mdx), [exemple de parsing communautaire](https://github.com/moshobo/appintheair-exporter).

Les noms de compagnie et types d’avion sont affichés lorsqu’ils sont présents dans le fichier. Les vols importés sans durée contribuent à la distance directe, mais pas au temps en l’air.

## CO₂e et exposition solaire

La fiche d’une trace estime les émissions passager avec les facteurs 2026 du UK DESNZ (Open Government Licence v3.0), affichées sans forçage radiatif en valeur principale et avec forçage radiatif en valeur secondaire. Les facteurs par kilomètre-passager moyen incluent déjà la majoration de 8 % pour le routage indirect : aucune majoration supplémentaire n’est appliquée. La distance orthodromique entre aéroports est utilisée quand leurs coordonnées sont disponibles, sinon la distance de la trace enregistrée. Les vols dont les deux aéroports sont hors du Royaume-Uni utilisent la catégorie officielle « international (non-UK) ». Source : [GOV.UK — Greenhouse gas reporting: conversion factors 2026](https://www.gov.uk/government/collections/government-conversion-factors-for-company-reporting).

La durée de jour, de crépuscule civil et de nuit ainsi que les levers et couchers de Soleil franchis en vol sont calculés localement toutes les cinq minutes à partir des équations solaires du [NOAA Global Monitoring Laboratory](https://gml.noaa.gov/grad/solcalc/calcdetails.html) (domaine public américain), avec un horizon à −0,833° (réfraction atmosphérique moyenne) et le crépuscule civil jusqu’à −6°. Les lacunes supérieures à 15 minutes sont ignorées, comme pour les statistiques de trace. Chaque carte dispose d’un volet dépliable « Comment c’est calculé » reprenant la méthode et la source.
