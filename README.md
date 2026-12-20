# Planar

Suivi de vol pour passagers : vols à venir (en ligne), suivi en vol **100 % hors ligne** grâce aux
capteurs du téléphone, et carnet de vols avec statistiques.

> Outil de divertissement et d'information, pas un instrument de navigation.

## Monorepo

| Dossier            | Rôle                                                                  |
| ------------------ | --------------------------------------------------------------------- |
| `apps/mobile`      | App Expo (SDK 58, Expo Router, TypeScript), iOS + Android             |
| `apps/backend`     | Proxy des fournisseurs de vol + service de surveillance push (J3–J4)  |
| `packages/shared`  | Modèle de données (`Flight`, `TrackPoint`…) et géodésie, TS pur       |
| `packages/stats`   | Statistiques (classiques et ludiques), fonctions pures testées        |
| `packages/tiles`   | Lecture/écriture PMTiles v3 (carte hors ligne), TS pur                |
| `packages/flight-engine` | Moteur de position (atmosphère standard, filtrage), TS pur      |
| `tools/data`       | Génération des données embarquées (aéroports, carte monde, polices)   |
| `docs/`            | Cadrage (`J0-cadrage.md`) et notes de conception                      |

Les paquets `packages/*` sont du TypeScript « effaçable » (pas d'`enum`) : Metro les compile pour
l'app, et Node ≥ 22.18 les exécute directement pour les tests (`node --test`), sans étape de build.

## Commandes (depuis la racine)

```bash
npm install          # installe tous les workspaces
npm run data         # génère les données hors ligne (aéroports, carte, polices)
npm run mobile       # expo start dans apps/mobile
npm test             # tests unitaires de tous les paquets
npm run typecheck    # tsc sur tous les workspaces
npm run lint         # expo lint (apps/mobile)
```

Ajouter une dépendance à l'app : `cd apps/mobile && npx expo install <paquet>`.

L'app utilise des modules natifs : il faut un **development build** (`npx expo run:ios`,
`npx expo run:android` ou `eas build --profile development`), pas Expo Go.
