# Vols entre amis

Mis à jour le 26 décembre 2026. L’étude de départ (CloudKit, Firebase, SharePlay…) est dans l’historique Git de ce fichier.

## Ce qui est en place

- Pas de compte. **Un lien par ami, à usage unique**, valable 7 jours. Chaque sens est un partage à part : Léa peut suivre Hugo sans que Hugo suive Léa.
- L’app partage les vols passés et à venir, chiffrés sur le téléphone (AES-256-GCM, `expo-crypto`). La clé est après le `#` du lien : ni le relais ni Cloudflare ne la reçoivent.
- Le relais (`relay.flyplanar.app` par défaut) garde le paquet chiffré et des empreintes de jetons. Son adresse se change dans **Réglages → Partage entre amis** ; elle voyage dans le lien, donc l’ami n’a rien à régler.
- Toucher le lien dans un message ouvre l’app. Collé dans la barre d’adresse de Safari, il affiche la page du relais (règle d’iOS) : son bouton « Ouvrir dans Planar » passe le même lien à l’app, sous la forme `planar://RELAIS/share/#…`.
- Retirer un ami coupe les deux sens. Hors ligne, la demande est gardée et répétée.

## Ce qui est partagé

Date, numéro, aéroports de départ et d’arrivée, et l’heure de départ et la durée quand elles sont enregistrées avec le vol. Rien d’autre : ni siège, ni réservation, ni position, ni tracé, ni appareil. Un vol peut être gardé privé.

**Jamais le statut reçu d’un fournisseur** : FlightAware interdit de transmettre ses données à un tiers. Le téléphone de l’ami demande le statut avec sa propre clé ou sa propre instance. C’est ainsi que la fiche d’un vol d’ami montre tout ce qui est public (statut, porte, avion, vol précédent, météo, horaires réels) sans rien demander de plus au partage. Les horaires d’un vol passé ne sont cherchés qu’à la demande, et gardés 7 jours.

## Où vont les vols d’un ami

Dans des tables à part (`friend_*`), jamais dans `flights` : ils n’entrent ni dans le Carnet, ni dans les statistiques, l’export, les widgets, les rappels ou la sauvegarde sur une instance. Ils sont effacés dès que le partage est terminé, ou après 30 jours sans confirmation du relais.

## Code

| Fichier | Rôle |
|---|---|
| `src/friends/protocol.ts` | liens, chiffrement, contenu des paquets, vérification de ce qui est reçu |
| `src/friends/relay.ts` | requêtes au relais |
| `src/friends/sync.ts` | échanges, invitations, fin d’un partage |
| `src/friends/store.ts` | tables locales |
| `src/friends/secrets.ts` | jetons et clés, dans le stockage sécurisé |
| `src/friends/status.ts` | statut des vols d’amis, avec le fournisseur de l’utilisateur |
| `src/components/friends/friend-flight-screen.tsx` | fiche d’un vol d’ami, avec les mêmes sections que les siens |

## Limites connues

- Un téléphone perdu sans sauvegarde ne peut plus couper ses partages. L’ami peut le faire, sinon le relais les efface après un an sans passage.
- Quelqu’un qui voit le lien avant l’ami peut prendre sa place. L’app montre que le lien a servi ; retirer l’ami coupe l’accès.
- Personne ne peut reprendre une capture d’écran.
