# Accessibilité et tests manuels — J6

## Contrôles de code

Le texte applicatif suit le réglage de taille du système jusqu’à 200 %. Les boutons exposent leur rôle et leur état désactivé ; les champs et lignes de vol ont un nom accessible. Les en-têtes de section du Carnet sont déclarés comme en-têtes. Les traces et imports du Carnet sont maintenant montés par une `SectionList` virtualisée.

Les contrastes texte/fond des composants colorés utilisent une encre foncée sur les dégradés clairs et une encre blanche sur le dégradé nuit. Le critère WCAG AA demande 4,5:1 pour les textes ordinaires ([W3C, SC 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)). Vérifications ponctuelles aux extrémités des dégradés : coucher de soleil 5,7:1, lagon 4,7:1, crépuscule 4,5:1, pré et clairière au-dessus de 7:1. L’accent, les couleurs de statut et les tons de réussite/avertissement du thème clair ont été assombris pour dépasser 4,5:1 avec leurs fonds.

Les GeoJSON du vol en cours et les chemins, projections et points du globe sont déjà dérivés avec `useMemo`. `loadLogbookMap` conserve aussi le résultat GeoJSON tant que la liste et les coordonnées des vols n’ont pas changé. La migration 7 indexe les dates et imports de vols, la recherche de vol par numéro/date et les traces terminées.

## Parité des traductions

`npm run i18n:check` compare les chemins de clés dans `apps/mobile/src/i18n/en.ts` et `fr.ts`. La CI l’exécute après les tests.

## Parcours Maestro

Les flows YAML couvrent l’ajout d’un vol, le lancement puis l’arrêt d’une simulation avec vérification dans le Carnet, et l’écran vide du Carnet. Ils sont lancés à la main, avec l’application installée sur un émulateur ou un simulateur :

```sh
maestro test -e APP_ID=fr.metrixmedia.planar .maestro/flows
```

Les scénarios utilisent CDG–NCE, des recherches dans la base d’aéroports embarquée et refusent les permissions de localisation et de notification. Ils n’ont pas été exécutés dans cet environnement : aucune cible Android ou iOS active n’est disponible. VoiceOver, TalkBack, la taille 200 % et les couleurs réelles restent donc à contrôler sur les deux plateformes.

## Références

- [React Native 0.88 — accessibilité](https://reactnative.dev/docs/0.88/accessibility)
- [React Native 0.88 — texte et taille de police](https://reactnative.dev/docs/0.88/text)
- [Expo SDK 58 — Expo Router Native Tabs](https://docs.expo.dev/versions/v58.0.0/sdk/router/native-tabs/)
- [Expo SDK 58 — SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/)
- [Maestro — sélecteurs](https://docs.maestro.dev/reference/selectors/core-selectors)
- [Maestro — tapOn](https://docs.maestro.dev/reference/commands-available/tapon)
