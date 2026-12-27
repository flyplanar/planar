# Vols en direct, vols passés et quota des API

## Quelle source, à quel rythme

`packages/shared/src/refresh-policy.ts` choisit les sources (`providersFor`) et l’intervalle (`refreshInterval`). Une seule source répond pour un vol : les réponses ne sont jamais mélangées, FlightAware l’interdit.

- Clés AeroDataBox et FlightAware : FlightAware pour les vols du jour et du lendemain, AeroDataBox au-delà. L’autre prend le relais si la première ne connaît pas le vol, refuse la clé ou n’a plus de quota.
- Une seule clé : plus le départ approche, plus le vol est actualisé. À moins de 3 h : 5 min (FlightAware, instance) ou 10 min (AeroDataBox, AirLabs) ; jusqu’à 3 jours : à chaque ouverture, au plus toutes les 15 min (3 h pour FlightAware au-delà d’un jour) ; puis 1, 3 et 6 jours.
- La date du dernier essai est gardée en base (`status_attempts`), pour ne pas repayer la même requête à chaque lancement.

`apps/mobile/src/flights/lifecycle.ts` lance ces passes à l’ouverture, au retour au premier plan et chaque minute tant que l’app est ouverte : mes vols, ceux des amis, puis les vols passés.

**En arrière-plan sur iOS**, `modules/background-refresh` demande un `BGAppRefreshTask` (environ 30 s) pour l’heure où le prochain vol du jour devra être actualisé, au plus tôt 15 min après. C’est iOS qui décide du moment, et il peut ne pas le faire si l’app est rarement ouverte ou fermée de force. La tâche de `expo-background-task`, plus longue et souvent nocturne, garde les cartes et la sauvegarde. Sur Android, WorkManager lance la tâche commune environ toutes les heures.

## Quota

`packages/shared/src/api-usage.ts` compte chaque requête avant son départ, `apps/mobile/src/providers/usage.ts` garde le total du mois et la limite.

| Fournisseur | Unité | Limite par défaut | Recalage |
|---|---|---|---|
| FlightAware | dollars, au prix public de chaque requête | 5 $ | `GET /account/usage` (gratuit), si la réponse contient `total_cost` |
| AeroDataBox | unités, 2 par requête | 400 | en-têtes `x-ratelimit-…unit…` de RapidAPI |
| AirLabs | requêtes | 1 000 | aucun |

Une requête qui ferait dépasser la limite ne part pas (`BudgetError`), même demandée à la main. La limite se change dans Réglages → Statut des vols. Les vols passés s’arrêtent plus tôt : 50 % de la limite en automatique, 80 % à la demande.

Limites connues : hors RapidAPI, AeroDataBox et AirLabs ne sont comptés que sur ce téléphone. Les prix ont été relevés le 27 décembre 2026.

## Avec une instance Planar

L’instance garde ses propres clés, son cache et ses limites ; le téléphone lui pose les mêmes questions qu’à un fournisseur (`packages/shared/src/instance.ts`) :

| Besoin | Route de l’instance | Avec une instance plus ancienne |
|---|---|---|
| Statut, et horaires réels d’un vol passé | `/v1/flights/{numéro}/{date}` | fonctionne, sans l’historique payant de FlightAware |
| Vol sans numéro | `/v1/routes/{départ}/{arrivée}/{date}` | l’app demande de mettre l’instance à jour |
| Vol précédent de l’avion | `/v1/flights/…/inbound` | la partie n’apparaît pas |
| Trace d’un vol FlightAware | `/v1/flights/…/track` | pas de trace |
| Trace des autres vols | adsb.lol, avec l’`icao24` donné par le statut | pas de trace |

Chaque réponse porte `X-Planar-Usage: day=3/30, month=45/200` : les requêtes de ton compte dans la journée et celles de toute l’instance dans le mois, avec leurs limites. Réglages → Statut des vols les affiche, et les redemande à l’ouverture (`GET /v1/usage`). Les vols passés s’arrêtent à 50 % ou 80 % de ces limites. Le téléphone ne bloque pas les autres demandes : l’instance refuse d’elle-même, et répond toujours avec ce qu’elle a en cache, qui ne compte pas.

La source d’origine reste indiquée dans chaque réponse : les données de FlightAware ne sont jamais complétées par adsb.lol, même à travers l’instance.

## Vols annulés

Une réponse « annulé » date l’annulation sur le vol (`cancelled_at`), envoie une notification (sauf si l’instance surveille déjà ce vol) et retire le vol du carnet, des statistiques, des rappels et du partage. Il reste visible dans Vols. Une réponse contraire le rétablit. Après coup, seul un vol prévu dans l’app et parti la veille au plus peut encore être marqué annulé : un vol importé, ajouté après son départ, plus ancien ou qui a une trace reste dans le carnet.

## Vols terminés

`apps/mobile/src/flights/history.ts` demande une fois les horaires réels, l’avion et la trace, du vol le plus récent au plus ancien. Le résultat est rangé avec le vol, donc sauvegardé sur l’instance.

- Horaires : AeroDataBox jusqu’à 364 jours (selon l’offre), FlightAware jusqu’à 9 jours, puis jusqu’à 2011 avec une offre payante (`/history`), AirLabs la veille.
- Trace : celle de FlightAware pour un vol qu’il a fourni ; sinon adsb.lol, seulement dans les 20 h après l’atterrissage, car son API ne sert que la journée en cours. Elle n’est gardée que si elle relie les deux aéroports, et jamais à la place d’une trace enregistrée.
- Un vol inconnu est redemandé trois fois au plus. Ajouter une clé relance la recherche.

La statistique « Perdu en retards » additionne les retards à l’arrivée ; une arrivée en avance ne les compense pas.

## Vol précédent de l’avion

`packages/shared/src/inbound.ts` trouve le vol que l’avion fait juste avant : par son identifiant chez FlightAware, par immatriculation chez AeroDataBox. Avec moins de 40 min au sol avant le départ prévu et au moins 5 min de retard, la fiche dit que le vol risque de partir en retard, ou explique un retard déjà annoncé. La position vient de FlightAware pour ses propres vols, d’AeroDataBox ou d’adsb.lol pour les autres.

## Live Activity et widgets

L’activité démarre à l’ouverture de l’app dans les 5 h avant le départ : iOS ne permet pas de la lancer en arrière-plan sans serveur push. Elle montre le compte à rebours, la porte, le retard et l’arrivée de l’avion, passe seule au compte à rebours de l’arrivée une fois l’heure de départ passée, puis le suivi du vol la reprend. Les widgets d’écran verrouillé existent en rond, en rectangle et en ligne.
