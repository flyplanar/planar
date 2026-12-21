# Instance Planar auto-hébergée

Ce service Node expose les statuts AeroDataBox normalisés et surveille des vols pour envoyer des notifications Expo. Il tourne directement avec le stripping TypeScript natif de Node (version 22.18 ou ultérieure), sans compilation.

## Démarrage avec Docker Compose

Depuis `apps/backend`, créez votre fichier de configuration puis démarrez le service :

```sh
cp .env.example .env
# Renseignez PLANAR_INSTANCE_TOKEN (généré avec `openssl rand -hex 32`) et AERODATABOX_KEY.
docker compose up -d --build
```

Le serveur refuse de démarrer tant que `PLANAR_INSTANCE_TOKEN` est vide, trop court, ressemble à une valeur d’exemple (`replace`, `example`, `changeme`…) ou manque de diversité de caractères. Générez-le avec :

```sh
openssl rand -hex 32
```

Compose publie le port 3000 sur `127.0.0.1` et conserve SQLite dans le volume `planar-data`. Le conteneur tourne avec un `init` minimal (`init: true`) : `docker compose down` envoie `SIGTERM`, le serveur cesse d’accepter des requêtes, attend la fin du contrôle de surveillance en cours puis ferme la base. Le code de l’application reste en lecture seule pour l’utilisateur `node`, qui ne peut écrire que dans `/data`. Placez un reverse proxy HTTPS devant le service. Le proxy doit transmettre `Authorization` et limiter l’accès réseau au backend. Ne publiez pas directement le port sur Internet.

Pour lancer le serveur hors Docker à la racine du dépôt :

```sh
npm install
cp apps/backend/.env.example apps/backend/.env
# Renseignez les valeurs dans apps/backend/.env puis exportez-les dans le shell.
npm start -w @planar/backend
```

Node ne charge pas automatiquement le fichier `.env` dans ce mode : exportez les variables ou utilisez votre gestionnaire de secrets. Le chemin SQLite par défaut est `./data/planar.sqlite`, soit `apps/backend/data/` avec `npm start -w`. `apps/backend/.env` et `apps/backend/data/` sont ignorés par Git : ne les ajoutez jamais à un commit, ils contiennent les secrets et les jetons Expo. `Ctrl+C` (`SIGINT`) arrête proprement le serveur.

## Configuration

| Variable | Requise | Valeur / rôle |
| --- | --- | --- |
| `PLANAR_INSTANCE_TOKEN` | Oui | Jeton Bearer de l’instance : au moins 32 caractères aléatoires (`openssl rand -hex 32`). Vide dans `.env.example` ; les valeurs d’exemple ou trop faibles sont refusées au démarrage. |
| `AERODATABOX_KEY` | Oui | Clé AeroDataBox fournie par la passerelle choisie. |
| `AERODATABOX_GATEWAY` | Oui | `rapidapi`, `apimarket` ou `direct`. |
| `HOST` | Non | Adresse d’écoute, par défaut `0.0.0.0`. |
| `PORT` | Non | Port d’écoute, par défaut `3000`. |
| `PLANAR_DATABASE_PATH` | Non | Fichier SQLite, par défaut `./data/planar.sqlite`; Compose utilise `/data/planar.sqlite`. |
| `RATE_LIMIT_MAX` | Non | Requêtes authentifiées par fenêtre, par défaut `60`. |
| `RATE_LIMIT_WINDOW_MS` | Non | Durée de la fenêtre en millisecondes, par défaut `60000`. |
| `WATCH_LIMIT_PER_TOKEN` | Non | Surveillances actives par jeton Expo, par défaut `20`. |
| `WATCH_LIMIT_TOTAL` | Non | Surveillances actives sur toute l’instance, par défaut `1000`. |

Le service compare les jetons d’instance avec une comparaison à temps constant. Il ne journalise ni les jetons ni les clés fournisseur. Le volume SQLite contient les jetons Expo des surveillances : protégez-le ainsi que ses sauvegardes. `/health` et `/openapi.json` sont publics ; les routes `/v1` exigent `Authorization: Bearer <PLANAR_INSTANCE_TOKEN>`. Le contrôle de débit est en mémoire et s’applique par jeton d’instance : comme tous les utilisateurs partagent ce jeton, c’est une limite globale de l’instance.

## Connexion de l’application

Dans Planar, ouvre **Réglages → Statut des vols**, sélectionne **Mon instance Planar**, puis saisis l’adresse HTTPS du reverse proxy et le même `PLANAR_INSTANCE_TOKEN` que sur le serveur. Le bouton de vérification appelle d’abord `/health`, puis une requête authentifiée de statut. L’adresse et le jeton sont conservés dans le stockage sécurisé du téléphone.

Après l’ajout d’un vol avec un numéro, l’application demande l’autorisation de notifications, récupère un jeton Expo associé au `projectId` présent dans `app.json`, puis crée une surveillance sur l’instance. Les données de vol et le jeton Expo sont donc transmis au serveur choisi. Pour supprimer une surveillance après l’effacement d’un vol, l’application appelle `DELETE /v1/watches/{id}` quand elle peut joindre la même instance ; en cas d’absence de réseau ou de changement du jeton, la surveillance distante expire automatiquement après l’arrivée. Les notifications à distance demandent un build de développement avec les identifiants de notifications configurés.

## API

La spécification OpenAPI est disponible à `GET /openapi.json`.

### Statut de vol

```sh
curl -H "Authorization: Bearer $PLANAR_INSTANCE_TOKEN" \
  "https://instance.example/v1/flights/TP123/2026-12-21?from=LIS&to=OPO"
```

Le numéro de vol est normalisé (espaces retirés, majuscules) puis validé : code compagnie de 2 ou 3 caractères, 1 à 5 chiffres et une lettre finale facultative (`TP123`, `U2 1234`, `TAP1234A`). Un numéro invalide produit `400 invalid_flight_number` sans appel au fournisseur.

Réponse `200` : `{ "report": <FlightStatusReport>, "attribution": { "name": "AeroDataBox", "url": "https://aerodatabox.com" } }`. Les réponses indiquent `X-Planar-Cache: HIT|MISS|STALE` (`STALE` : le fournisseur a échoué temporairement, par exemple quota atteint, et le service renvoie le dernier statut conservé). Une absence de vol produit `404`; un quota fournisseur sans statut conservé `429`; les autres erreurs fournisseur `502`.

### Surveillance et notifications

```sh
curl -X POST -H "Authorization: Bearer $PLANAR_INSTANCE_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"number":"TP123","date":"2026-12-21","from":"LIS","to":"OPO","expoPushToken":"ExpoPushToken[replace-with-device-token]","locale":"fr"}' \
  "https://instance.example/v1/watches"

curl -X DELETE -H "Authorization: Bearer $PLANAR_INSTANCE_TOKEN" \
  "https://instance.example/v1/watches/ID_RETOURNE"
```

`locale` vaut `en` (par défaut) ou `fr`. La création renvoie `201` ; si le même appareil (jeton Expo) surveille déjà ce vol (numéro, date, départ, arrivée), le service renvoie `200` avec l’identifiant existant, sans appel au fournisseur. Au-delà de `WATCH_LIMIT_PER_TOKEN` surveillances pour un jeton, la réponse est `429 watch_limit_device` ; au-delà de `WATCH_LIMIT_TOTAL` sur l’instance, `429 watch_limit_instance`.

Le serveur planifie au plus un contrôle à J-1, H-3 et H-1 avant le départ, puis un contrôle à l’arrivée selon les horaires fournis. Si le fournisseur ne donne pas d’horaire d’arrivée, le service prend une estimation à six heures après le départ. Après une interruption du service, les contrôles déjà passés ne sont pas rejoués : un seul contrôle de rattrapage a lieu, puis la surveillance passe au prochain contrôle encore à venir. Les surveillances d’un même vol dues au même moment partagent un seul appel au fournisseur.

Le service notifie les changements de statut, porte, terminal et les variations de retard d’au moins cinq minutes par rapport à la dernière valeur notifiée : une dérive lente finit donc par être signalée. Si l’arrivée n’est pas encore confirmée au contrôle d’arrivée, il refait au plus trois contrôles (30 minutes, 90 minutes puis 3 heures après l’arrivée estimée), puis supprime la surveillance. Une surveillance est supprimée après un statut terminal (arrivé, annulé ou dérouté), et dans tous les cas 24 heures après le contrôle d’arrivée.

Erreurs : un échec de notification n’entraîne jamais de nouvel appel au fournisseur. Le dernier statut est enregistré et la surveillance avance ; après un échec temporaire d’Expo, le changement est renvoyé au contrôle suivant. Si Expo signale un jeton invalide (`DeviceNotRegistered`, `InvalidCredentials`, `MismatchSenderId`), toutes les surveillances de ce jeton sont supprimées. Une erreur du fournisseur est réessayée avec un délai exponentiel (5 minutes, doublé à chaque échec, plafonné à 2 heures et jamais au-delà du prochain contrôle prévu). Un quota atteint (`429`) suspend tous les contrôles pendant au moins une heure, puis plus longtemps en cas de récidive (jusqu’à 24 heures). Une clé refusée (`401`/`403`) désactive les contrôles jusqu’au redémarrage de l’instance avec une configuration corrigée. Seuls les jetons Expo sont acceptés et les notifications passent par Expo Push Service.

## Cache et licences

Sept jours est la durée maximale de conservation : les réponses normalisées mises en cache et les snapshots de surveillance sont purgés au plus tard sept jours après leur récupération auprès du fournisseur (et non après la création de la surveillance), ce qui respecte la durée maximale de cache indiquée pour AeroDataBox. Pour servir `GET /v1/flights`, le service applique en plus une durée de fraîcheur selon la phase du vol : 5 minutes dans les 3 heures avant le départ et en vol, 30 minutes dans les 24 heures précédentes, 3 heures jusqu’à trois jours avant, 12 heures au-delà, 6 heures pour un vol terminé. Une réponse « vol introuvable » est mise en cache 30 minutes. L’instance auto-hébergée peut utiliser AeroDataBox pour plusieurs utilisateurs finaux selon le modèle de licence End Use présenté dans le cadrage J0. FlightAware Personal reste limité à un utilisateur : cette instance ne s’en sert pas comme fournisseur partagé.

## Vérification

À la racine du dépôt : `npm run typecheck` et `npm test`. Les tests backend injectent des réponses AeroDataBox et Expo Push simulées ; ils n’effectuent aucun appel réseau réel.
