# POI hors ligne

## Données et licences

Le générateur `tools/data/build-pois.ts` combine trois couches Natural Earth à l’échelle 1:110m (villes peuplées, lacs et points de relief) avec le fichier GeoNames `cities15000.zip`. Le script conserve les villes, filtre les géométries invalides et regroupe le résultat dans des fragments JSON de cellules de 20°.

Natural Earth indique que tous ses jeux raster et vectoriels sont dans le domaine public ; l’attribution n’est pas obligatoire. Crédit facultatif : « Made with Natural Earth ». [Conditions officielles Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). Les fichiers sont téléchargés depuis le CDN NACIS pointé par le site Natural Earth.

GeoNames propose ses données sous CC BY 4.0 et demande de créditer GeoNames avec un lien ou une autre référence. Planar affiche « GeoNames, geonames.org » dans Crédits et Licences. [Conditions de téléchargement et licence officielles GeoNames](https://www.geonames.org/export/), [page À propos](https://www.geonames.org/about.html), [texte CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Publication et préparation d’un vol

Le workflow mensuel télécharge et publie les fragments Natural Earth/GeoNames comme sources du manifeste, à côté des archives PMTiles. Chaque vol sélectionne les cellules qui croisent son orthodromie. Le plan commence à 80 km de part et d’autre et rétrécit à 50, 25 puis 0 km si la somme des fragments dépasse le budget de 64 Mio. Les features sont ensuite filtrées par distance exacte à la route et enregistrées dans `Documents/packs/poi-<flight-id>.json`. Le fichier local et le total estimé des fragments restent chacun sous 64 Mio.

La projection de chaque point sur les petits segments de l’orthodromie fournit son ordre le long de la route, son écart à la ligne et son côté relatif à la direction du vol. Dans la vue Carte, la liste « Lieux près du trajet » donne les trois lieux les plus proches de l’avion le long de la route (dans une fenêtre de 200 km), avec leur côté et leur écart à la ligne ; les vingt plus proches sont aussi pointés et nommés sur la carte. Ces informations viennent du pack local, sans requête réseau pendant le vol.

Pour régénérer les données :

```sh
npm run pois -w @planar/data-tools
```

Le script accepte un dossier de sortie en premier argument et écrit par défaut sous `dist/pois`. Le workflow mensuel publie tous les fragments présents dans ce dossier.

## Limites

La source GeoNames cities15000 ne couvre que ses lieux habités au seuil de population du jeu ; ce n’est pas un répertoire exhaustif des villages. Natural Earth 1:110m privilégie les grands éléments visibles à l’échelle mondiale. Les lacs polygonaux sont représentés par le centre moyen de leurs sommets. Le classement gauche/droite est relatif à la route planifiée ; un changement de route en temps réel n’est pas recalculé.
