# Avancement

> Mis à jour le 2026-12-20. Le détail de chaque jalon est dans `docs/J*.md`. Le plan complet est dans `docs/J0-cadrage.md` §4.

| Jalon | État | Contenu livré |
|---|---|---|
| **J0** Cadrage | ✅ | Monorepo, modèle de données, géodésie, stats, CI |
| **J1a** Spike | ✅ | Onglets natifs, thème, FR/EN, aéroports et pistes embarqués, carte monde z0–5 hors ligne, suivi en arrière-plan, baromètre |
| **J1b** Données | ✅ | Workflow mensuel → GitHub Releases (monde z6, z9, z10 ouest/est) et manifeste vérifié ; plans d'aéroport OSM par vol. *Reste : POI* |
| **J1c** Préparation | ✅ | Ajout manuel d'un vol, orthodromie, distance et durée estimée, packs hors ligne (monde + corridor extrait sur le téléphone, plafonné à 64 Mio, réduit automatiquement), « Prêt pour le vol ✅ », gestion des cartes et de la source des données. *Reste : relief (AGL)* |
| **J1d** En vol | ✅ | Carte à 3 sources (monde, corridor, plans d'aéroport), route, distance restante, ETA, alerte hors route |
| **J1e** Simulation | ✅ | Vol simulé le long de la route (×1, ×10, ×60) dans le vrai pipeline. *Reste : enregistreur brut et traces de test réelles* |
| **J2** Moteur | 🟡 | Filtre GPS qui se recale tout seul, détection des phases, vitesse verticale, estime avec cercle d'incertitude. *Reste : EKF baro + GNSS, module natif `planar-sensors` (baromètre écran éteint sur Android), échantillonnage adaptatif* |
| **J3** Vols à venir | ⏳ | Fournisseurs BYOK, scan de carte d'embarquement, instance Docker |
| **J4** Notifications | ⏳ | Live Activity, widgets, push |
| **J5** Carnet | 🟡 | Carnet des traces, stats classiques et ludiques (tour de la Terre, Lune, dilatation du temps), export GPX/CSV. *Reste : imports, badges, récap annuel* |
| **J6** Finitions | ⏳ | — |

## À vérifier sur appareil

Rien de ce qui suit n'a encore été testé sur un vrai téléphone :
- le rendu MapLibre des PMTiles locaux ;
- le suivi en arrière-plan prolongé ;
- l'extraction du corridor par requêtes Range sur le réseau mobile ;
- les redirections de GitHub Releases.

**Le dépôt est privé** : l'app ne peut donc pas télécharger les releases de données. Il faut un dépôt public, une copie publique des données ou un CDN, à régler dans *Réglages → Cartes hors ligne → Source des données*.
