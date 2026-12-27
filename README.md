# Planar

Suivi de vol pour passagers : vols à venir (en ligne), suivi en vol **100 % hors ligne** grâce aux
capteurs du téléphone, et carnet de vols avec statistiques.

> Outil de divertissement et d'information, pas un instrument de navigation.

## Fonctionnalités

- Prépare des vols manuellement ou depuis une carte d’embarquement, puis consulte leur statut auprès d’un fournisseur configurable ou d’une instance Planar auto-hébergée.
- Télécharge les cartes, plans d’aéroport, relief et points d’intérêt de la route pour une consultation hors ligne. Le suivi en vol conserve la position sur l’appareil et affiche la route, les instruments, l’AGL quand les référentiels verticaux sont compatibles et une simulation.
- Garde les traces et vols importés dans un Carnet hors ligne : globe, statistiques par année, import/export GPX et KML, imports CSV pris en charge et récapitulatif partageable.
- Consulte la météo d’aéroport et l’avion entrant lorsque les services en ligne correspondants sont configurés.

Les champs transmis aux services externes et leurs limites sont décrits dans l’écran **Réglages → Données et confidentialité** et dans la [politique de confidentialité](docs/privacy-policy.md).

## Instance auto-hébergée

Le serveur optionnel fournit un proxy de statut et des notifications de surveillance de vol. Le guide de déploiement, les variables de configuration et les règles de licence sont dans [apps/backend/README.md](apps/backend/README.md). Il faut publier l’instance derrière HTTPS et la configurer dans **Réglages → Instance Planar**.

## Captures

Les captures de store doivent venir de l’interface installée en français et en anglais, avec des données de démonstration et sans identité de compagnie. Le [scénario de captures et les fiches de store](docs/store-listings.md) décrivent les écrans attendus ; les images finales restent à produire sur appareil.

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

## Documentation

- [Cadrage et licences](docs/J0-cadrage.md)
- [Toutes les fonctionnalités : faites, en cours, prévues](docs/fonctionnalites.md)
- [Avancement des jalons](docs/avancement.md)
- [Politique de confidentialité](docs/privacy-policy.md)
- [Fiches de store et captures](docs/store-listings.md)
