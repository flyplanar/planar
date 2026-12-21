# Notifications et widget Android

Le suivi de localisation Android conserve la notification de premier plan configurée par Expo Location. En complément, Planar publie une notification locale silencieuse et persistante avec l’itinéraire, la phase, la distance restante et l’heure d’arrivée estimée. Le texte est rafraîchi sur changement de phase ou après 15 secondes au maximum, puis retiré à l’arrêt du suivi. L’app ne demande pas une autorisation de notification à chaque démarrage : si l’utilisateur l’a refusée, le suivi GNSS continue et seul le résumé persistant manque.

Expo Notifications SDK 58 expose `sticky` pour garder une notification Android ouverte et les champs habituels de titre/corps. Sa surface ne contient pas de notification Android 16 `ProgressStyle` ni de Live Update Android ; la progression est donc du texte local et silencieux. Expo Location n’expose pour sa notification de service que son titre, son corps, sa couleur et l’arrêt à la destruction. Le résumé utilise une deuxième notification car l’API Location ne permet pas de modifier dynamiquement celle du service quand les positions arrivent en arrière-plan.

Le widget Android « Prochain vol » utilise `expo-widgets` et son `updateSnapshot`. Planar le met à jour au premier plan et dans la tâche de fond optionnelle partagée avec la préparation des packs. La documentation SDK 58 décrit l’intervalle de `expo-background-task` comme inexact, avec un minimum de quinze minutes sur Android : WorkManager décide du moment réel et peut repousser l’exécution selon l’état du téléphone. Le widget n’est donc pas une source de temps réel.

## Vérification

La configuration `expo-widgets`, le composant Android et la synchronisation en tâche de fond sont présents. Les contrôles Node, TypeScript et lint vérifient le code du client ; la notification native persistante et le widget doivent encore être observés sur Android avec un build de développement. Un Pixel 7 et un Pixel 9 virtuels sont configurés sur la machine, mais aucun appareil ADB n’était démarré lors de cette passe.

## Sources

- [Expo SDK 58 — Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/)
- [Expo SDK 58 — Widgets Android et `updateSnapshot`](https://docs.expo.dev/versions/v58.0.0/sdk/widgets/)
- [Expo SDK 58 — BackgroundTask et intervalle inexact](https://docs.expo.dev/versions/v58.0.0/sdk/background-task/)
- [Expo SDK 58 — notification du service de localisation](https://docs.expo.dev/versions/v58.0.0/sdk/location/)
