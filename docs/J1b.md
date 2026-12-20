# J1b — Chaîne de données hors ligne

## Ce que publie la CI

Le workflow `.github/workflows/data.yml` tourne le 3 de chaque mois, ou à la main via *Actions → Data release → Run workflow*. Il part du dernier build quotidien Protomaps et d'OurAirports, et publie la release `data-AAAAMMJJ` :

| Fichier | Rôle | Taille | Usage |
|---|---|---|---|
| `app-assets-…` (airports.db, world.pmtiles z0–5, polices) | `app` | ~19 Mo | embarqués dans l'app au build EAS |
| `world-z6.pmtiles` | `pack` | ~45 Mo (≤ 64 Mio, D10) | téléchargé en entier par l'app au 1er lancement (J1c) |
| `world-z9.pmtiles` | `source` | ~1,6 Go | lu par requêtes Range uniquement, pour extraire le corridor d'un vol (J1c) |
| `world-z10-west/east.pmtiles` | `source` | ~1,1 Go chacun | idem ; z10 est coupé en deux pour rester sous la limite GitHub de 2 Gio par fichier |
| `manifest.json` | — | quelques Ko | taille, SHA-256, zooms et emprise de chaque fichier |

`data-latest/manifest.json` pointe toujours vers la release la plus récente.

Le script `tools/data/manifest.ts` **refuse de publier** si un `pack` dépasse 64 Mio ou si un fichier dépasse 2 Gio.

## Coût : 0 €

- **Une exécution par mois**, d'environ 30 à 60 minutes de runner.
  - En dépôt public, les minutes Actions sont illimitées.
  - En dépôt privé, le forfait gratuit donne 2 000 minutes par mois.
- Aucun *artifact* Actions n'est utilisé, donc pas de quota de stockage consommé. Tout passe par les Releases.

> ⚠️ Les assets d'une release d'un **dépôt privé** ne sont pas téléchargeables sans authentification. L'app et le build EAS ne pourront les lire que si les données sont publiques : dépôt public, dépôt public dédié aux données, ou CDN.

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

## Reste à faire dans J1b

- **Couche aéroports OSM** (pistes, taxiways, aires de stationnement, terminaux, portes) : via Overpass, ou en réutilisant le fichier ODbL d'AirTrail.
- **POI** (Natural Earth, GeoNames).
- **Premier lancement réel du workflow** : mesurer les tailles et durées, et vérifier l'empreinte SHA-256 épinglée de `go-pmtiles` 1.31.2.
