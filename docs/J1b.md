# J1b — Chaîne de données hors ligne

## Ce que publie la CI

Le workflow `.github/workflows/data.yml` tourne le 3 de chaque mois, ou à la main via *Actions → Data release → Run workflow*. Il part du dernier build quotidien Protomaps, d'OurAirports, de Soaring Symbols v0.6.6 (MIT) et des compagnies actives de Wikidata (CC0), puis publie la release `data-AAAAMMJJ` :

| Fichier | Rôle | Taille | Usage |
|---|---|---|---|
| `app-assets-…` (airports.db, airlines.db, world.pmtiles z0–5, polices) | `app` | ~19,4 Mo, dont ~0,84 Mo pour `airlines.db` | embarqués dans l'app au build EAS |
| `world-z6.pmtiles` | `pack` | ~45 Mo (≤ 64 Mio, D10) | téléchargé en entier par l'app au 1er lancement (J1c) |
| `world-z9.pmtiles` | `source` | ~1,6 Go | lu par requêtes Range uniquement, pour extraire le corridor d'un vol (J1c) |
| `world-z10-west/east.pmtiles` | `source` | ~1,1 Go chacun | idem ; z10 est coupé en deux pour rester sous la limite GitHub de 2 Gio par fichier |
| `manifest.json` | — | quelques Ko | taille, SHA-256, zooms et emprise de chaque fichier |

`data-latest/manifest.json` pointe toujours vers la release la plus récente.

`airlines.db` garde les codes OACI/IATA, noms, couleurs et attributions éventuelles du catalogue Soaring Symbols. Le build convertit ses icônes SVG carrées en PNG 96 × 96 à fond transparent, puis complète les codes et noms manquants avec les compagnies Wikidata sans date de dissolution (P576). Les logos restent intégrés à l'app et leur affichage ne fait aucune requête réseau.

Le script `tools/data/manifest.ts` **refuse de publier** si un `pack` dépasse 64 Mio ou si un fichier dépasse 2 Gio.

## Coût : 0 €

- **Une exécution par mois**, d'environ 30 à 60 minutes de runner.
  - En dépôt public, les minutes Actions sont illimitées.
  - En dépôt privé, le forfait gratuit donne 2 000 minutes par mois.
- Aucun *artifact* Actions n'est utilisé, donc pas de quota de stockage consommé. Tout passe par les Releases.

> Les assets d'une release d'un **dépôt privé** ne sont pas téléchargeables sans authentification. Les données sont donc publiées dans le dépôt public dédié `metrixmedia/planar-data`.

## Changer d'hébergeur (CDN, R2…)

Tout suit la même disposition, celle de GitHub Releases :

```
<base>/data-latest/manifest.json
<base>/<tag>/<nom>
```

Pour changer d'hébergeur, deux modifications suffisent :

1. Remplacer l'étape **Publish (GitHub Releases)** du workflow par un envoi vers le nouvel hôte. Par exemple, `rclone copy dist/upload r2:planar/$TAG` puis `manifest.json` dans `data-latest/`.
2. Changer `DEFAULT_DATA_BASE_URL` dans `packages/shared/src/data.ts`. Les scripts acceptent aussi la variable `PLANAR_DATA_BASE_URL`, sans toucher au code.

## Build EAS

Le hook `eas-build-post-install` de l'app lance `tools/data/fetch-app-data.ts`. Ce script télécharge les fichiers `app` du dernier manifeste et vérifie leur taille et leur SHA-256. Si aucune release n'est accessible, il régénère les données depuis les sources (`npm run data`), ce qui est plus lent.

## Premier lancement (2026-12-20)

Le workflow a réussi en **3 min 23**. L'empreinte SHA-256 épinglée de `go-pmtiles` 1.31.2 est confirmée. Release `data-20261220` :

| Fichier | Taille |
|---|---|
| `world-z6.pmtiles` | 45,2 Mo |
| `world-z9.pmtiles` | 1,60 Go |
| `world-z10-west.pmtiles` | 0,80 Go |
| `world-z10-east.pmtiles` | 1,45 Go |
| données de l'app | 18,6 Mo |

## Plans d'aéroport (OSM)

Au lieu d'une couche mondiale générée par la CI, l'app interroge **Overpass** quand on prépare un vol : une requête par aéroport, de départ et d'arrivée. Elle récupère tous les objets `aeroway` (piste, taxiway, taxilane, aire de stationnement, terminal, hangar, porte, poste de stationnement, point d'attente) dans un rayon de 5 km, et les garde en GeoJSON.

- Exemple, Nice : 173 Kio.
- Le plan est partagé entre les vols et rafraîchi chaque mois.
- Il est facultatif : en cas d'échec, l'app affiche un avertissement et le vol reste prêt.
- Il est dessiné à partir du zoom 11.
- L'endpoint Overpass se configure dans *Réglages → Cartes hors ligne → Serveur Overpass* ; les plans déjà en cache restent réutilisés jusqu'à leur expiration.

Pourquoi ce choix :
- c'est gratuit pour la CI ;
- c'est raisonnable pour l'instance publique Overpass, avec deux petites requêtes par vol à l'initiative de l'utilisateur ;
- les données sont toujours à jour.

## Reste à faire

- **POI** : les points Protomaps gardent leur nom hors ligne. Les villes Natural Earth et GeoNames, les lacs et points de relief Natural Earth sont publiés chaque mois en fragments de 20° (sources du manifeste) ; la préparation d’un vol télécharge ceux qui croisent sa route et garde un pack POI filtré, classé à gauche, à droite ou à la verticale. La vue Carte en vol montre les lieux proches sur la carte et dans la liste « Lieux près du trajet ». Détails dans [poi-hors-ligne.md](poi-hors-ligne.md). Reste : les résumés Wikipedia prévus au cadrage.
- Éventuellement, un miroir Overpass sur l'instance auto-hébergée.
