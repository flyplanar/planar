# Frontières de fuseaux horaires hors ligne

## Données

Planar utilise le GeoJSON `timezones-with-oceans.geojson.zip` de la release **2026f** de [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder/releases/tag/2026f). Chaque forme porte un identifiant `tzid` de la base IANA. La variante complète `with-oceans` conserve les identifiants distincts; la variante `now` fusionne des zones qui ont actuellement la même heure et ne convient pas à l’affichage demandé.

Les formes sont simplifiées par Planar avec une tolérance de 0,002 degré et arrondies à quatre décimales avant d’être ajoutées à la table `timezones` de l’asset autonome `timezones.db`. Les requêtes testent les points enregistrés d’une trace, décimés à 1 024 points au plus par défaut, et renvoient les identifiants distincts dans l’ordre de leur première intersection.

## Limites

- Les contours sont approximatifs et issus d’OpenStreetMap; quelques frontières maritimes et zones inhabitées sont estimées ou absentes dans la source.
- La généralisation peut déplacer une frontière d’environ 250 mètres au plus selon la latitude. Le résultat décrit le centre de la trace et n’ajoute pas de largeur de corridor autour de l’avion.
- Les frontières correspondent à la release de données 2026f; le calcul ne modélise pas les changements historiques de frontières. Les règles d’heure historiques ou futures restent celles de la base IANA du système lorsque le code utilise un identifiant retourné.
- Les fuseaux océaniques utilisent les identifiants IANA `Etc/GMT…`, dont le signe POSIX est inversé par rapport à la convention intuitive est/ouest.

Ce résultat est une statistique de carnet, pas une donnée de navigation.

## Licence et attribution

Les frontières de timezone-boundary-builder sont dérivées de données OpenStreetMap. Le projet fournit séparément son code sous MIT et ses données sous [Open Database License (ODbL) 1.0](https://github.com/evansiroky/timezone-boundary-builder/blob/2026f/DATA_LICENSE). L’asset `timezones.db` reste distinct des bases Natural Earth et GeoNames. Sa table `meta` garde l’URI de licence et les paramètres de génération; le générateur et cette documentation décrivent aussi la transformation appliquée par Planar. Les releases de données distribuent la base dérivée entière avec son schéma lisible.

Attribution affichée dans l’app : « IANA timezone boundaries from timezone-boundary-builder 2026f, based on OpenStreetMap data and licensed under ODbL 1.0. »

## Génération

`npm run data` construit la base POI puis `timezones.db`. `tools/data/build-timezones.ts` télécharge la release épinglée et écrit `apps/mobile/assets/data/timezones.db`. Le manifeste de données inclut cet asset autonome. Le workflow mensuel appelle le même script après `build-pois.ts`. Mettre à jour `TIMEZONE_BOUNDARY_RELEASE` après vérification d’une nouvelle release officielle.
