# Relief hors ligne et hauteur AGL

## Source, format et attribution

L’application lit les tuiles d’élévation publiques AWS Terrain Tiles (registre AWS Open Data : [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)). Le registre indique un accès au bucket S3 sans compte AWS. Pour les tuiles Terrarium utilisées ici, l’URL est :

```text
https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png
```

Le composant de vol télécharge le niveau `z8`. Les images de ce point de terminaison sont des PNG 256 × 256 en projection Web Mercator. Chaque pixel code une élévation en mètres dans les canaux RGB :

```text
élévation = R × 256 + G + B / 256 − 32768
```

Cette formule et la taille des tuiles sont décrites dans la documentation de format de [Tilezen Joerd](https://github.com/tilezen/joerd/blob/master/docs/formats.md). Le décodeur gère PNG RGB/RGBA 8 bits non entrelacé et les cinq filtres de lignes PNG ; les tuiles Terrarium AWS sont vérifiées comme PNG RGB 256 × 256.

Le bucket est un assemblage de jeux d’élévation aux licences et mentions variables. Le dépôt Joerd est sous MIT pour son code, mais cette licence ne couvre pas à elle seule les données. La [liste officielle d’attribution Joerd](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) demande des crédits par source, notamment ArcticDEM, Geoscience Australia, les données ouvertes autrichiennes, les données canadiennes, Copernicus/EU-DEM, NOAA/ETOPO1, INEGI, LINZ, Kartverket, l’Environment Agency et l’USGS (3DEP, GMTED2010 et SRTM). Les notices de licence propres aux sources restent applicables.

Le crédit de l’application nomme AWS Terrain Tiles et Tilezen/Mapzen, indique que les licences dépendent des sources et donne accès à la liste complète des attributions. Les crédits et licences sont accessibles depuis **Réglages → À propos → Crédits et licences**. Accès vérifié le 21 décembre 2026.

## Taille et conservation

Le relief est un pack de vol autonome en `z8`, défini par les tuiles qui couvrent l’orthodromie avec un corridor initial de 100 km. Si l’estimation dépasse le budget, le rayon est réduit par paliers à 75, 50, 25, 10 puis 0 km, comme pour les packs de carte. Avant le téléchargement, la taille est estimée à partir du nombre de tuiles, avec une borne de 200 Kio par PNG RGB 256 × 256 et une marge pour l’index. Cette borne couvre les lignes brutes, la compression zlib et les blocs PNG. Le téléchargement est refusé si même l’estimation du corridor réduit dépasse 64 Mio. Les octets réellement reçus et l’index sont aussi contrôlés avant l’écriture finale afin que le pack enregistré ne dépasse pas 64 Mio.

Chaque tuile terminée est gardée séparément ; une nouvelle préparation valide et réutilise ces fichiers, puis ne retélécharge que les tuiles manquantes ou invalides. Un transfert interrompu laisse son fichier temporaire supprimable et reprenable au nouvel essai. Les fichiers restent dans `Documents/packs` pour la consultation hors ligne et sont supprimés avec le pack ou le vol.

Le niveau z8 est volontairement peu détaillé : la cellule mesure environ 610 m nord-sud à l’équateur, et sa largeur diminue aux hautes latitudes. L’AGL issu de ce relief est une estimation de loisir, jamais une valeur de sécurité ou de navigation.

## Référentiel vertical et AGL

Dans [Expo Location SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/location/), `coords.altitude` est défini au-dessus de l’ellipsoïde WGS84. `coords.mslAltitude` donne l’altitude au-dessus du niveau moyen de la mer sur iOS et Android 14+, mais reste `null` sur Android 13 et antérieur. Planar conserve `altGnssM` en hauteur ellipsoïdale et, lorsque le système la fournit, conserve aussi `altMslM`.

Le relief Terrarium code des hauteurs en mètres issues de plusieurs jeux de données ; la documentation du format ne garantit pas un géoïde unique pour tout le mosaïque. On ne soustrait donc pas directement une hauteur ellipsoïdale GNSS à une hauteur terrain orthométrique. La fonction AGL utilise `altMslM` si disponible, sinon accepte la séparation géoïdale `N = h − H` fournie par l’appelant et calcule `AGL = (h − N) − terrain`. Sans altitude MSL ni correction `N`, elle retourne `null`. Aucun modèle de géoïde global n’est embarqué dans ce jalon ; en conséquence, l’AGL n’est pas calculable à partir du seul `altGnssM` sur Android 10 à 13.

Le PFD affiche `RA` sous 2 500 ft AGL, la met en évidence sous 500 ft et en rouge sous 100 ft ; la vue Carte affiche aussi l’AGL quand il est calculable. Il s’agit d’une indication visuelle sans alarme sonore. La valeur reste limitée par la résolution z8 et les référentiels locaux des sources : elle ne sert pas au guidage, à une alerte de proximité du sol ni à l’évitement d’obstacles.
