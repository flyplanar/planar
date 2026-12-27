---
title: Planar — politique de confidentialité
---

# Politique de confidentialité — Planar

Dernière mise à jour : 22 décembre 2026

> English version below.

## Français

### En bref

Planar ne crée pas de compte. Le seul serveur que nous exploitons est le relais du partage entre amis : l’app ne le contacte que si tu partages tes vols ou suis ceux d’un ami, et il ne peut pas lire ces vols. Par défaut, les vols, traces GNSS, réglages, relevés de capteurs et cartes téléchargées restent sur le téléphone. Quand tu connectes une instance Planar, la sauvegarde automatique s’active par défaut et les vols et traces terminés sont envoyés à l’instance que tu as choisie. Tu peux la désactiver dans Réglages → Instance Planar. La position GNSS en direct reste sur le téléphone.

### Données conservées sur le téléphone

L’application conserve les vols et les aéroports que tu ajoutes, les traces et leurs statistiques, les réglages, les cartes téléchargées et, si tu l’actives, les relevés bruts des capteurs. Chaque trace garde ses positions et, si le téléphone la mesure, la pression cabine. Les cartes d’embarquement sont lues localement depuis la caméra, une image ou Wallet ; leur contenu n’est pas envoyé par Planar. Les données restent jusqu’à leur suppression dans l’application. Les sauvegardes iCloud ou Google du téléphone peuvent aussi en contenir si tu as activé la sauvegarde système.

Les logos de compagnies sont inclus dans l’app. Leur affichage se fait depuis les données locales et n’envoie aucune donnée. Les vols sauvegardés comprennent leur ligne locale complète, notamment les dates, aéroports, numéro, siège et champs de carnet disponibles. Les traces terminées comprennent leurs points enregistrés, leur résumé et les échantillons de batterie. Les traces simulées et le suivi en cours sont exclus.

La localisation sert à afficher et enregistrer la trace quand tu démarres le suivi. Les fichiers exportés ne quittent le téléphone que lorsque tu choisis une destination dans la feuille de partage.

### Requêtes réseau facultatives

Les fournisseurs et serveurs choisis reçoivent les informations nécessaires à la fonctionnalité demandée. Comme toute destination réseau, ils voient l’adresse IP de la connexion.

| Fonction | Informations envoyées |
|---|---|
| Recherche de trajet habituel | Numéro de vol vers adsbdb |
| Statut d’un vol | Numéro, date et aéroports vers le fournisseur configuré (AeroDataBox, FlightAware, AirLabs ou ton instance Planar) ; les clés AeroDataBox et FlightAware passent dans les en-têtes, tandis que l’API AirLabs exige sa clé dans l’URL |
| METAR et TAF | Codes d’aéroport vers AviationWeather.gov |
| Position ADS-B de l’avion suivi ou entrant | Immatriculation ou indicatif ICAO exact vers adsb.lol. Si un statut récent ne fournit ni l’un ni l’autre, les indicatifs possibles sont construits à partir du code compagnie et du numéro du vol ; adsbdb reçoit seulement le code compagnie, et uniquement s’il faut le convertir d’IATA en ICAO. Un statut FlightAware désactive cette recherche. La comparaison entre la position du téléphone et la position ADS-B se fait sur l’appareil. Les positions ADS-B peuvent manquer ou être anciennes ; en direct, elles restent uniquement dans la mémoire de l’app et sont réutilisées au plus 90 secondes. Une fois ton vol terminé, l’adresse ADS-B de l’avion est envoyée à adsb.lol pour récupérer la trace du vol, enregistrée dans ton carnet (désactivable dans Réglages → Statut des vols) |
| Recherche d’un vol sans numéro, vol précédent de l’avion et vols passés | Aéroports et date, immatriculation ou identifiant du vol, numéro et date des vols passés, vers le fournisseur de statut dont tu as saisi la clé ou ton instance Planar, qui interroge les siens et garde la réponse 7 jours. FlightAware est aussi interrogé sur la consommation de ta clé |
| Photos d’avions (désactivées par défaut) | Immatriculation de l’avion des vols que tu ouvres vers Planespotters.net ; l’image est chargée directement depuis ses serveurs et n’est pas enregistrée sur le téléphone. Réglable dans Réglages → Affichage. |
| Plans d’aéroport | Coordonnées de l’aéroport vers le serveur Overpass configuré |
| Cartes et relief | Requêtes vers la source de données configurée ; les coordonnées des tuiles de relief choisies à partir de la route enregistrée figurent dans les URL, mais la position GNSS courante n’est pas envoyée |
| Surveillance par notifications | Jeton Expo et détails du vol vers l’instance Planar que tu as configurée, puis le service Expo Push pour l’envoi. Automatique pour chaque vol que tu ajoutes et pour ceux des 7 prochains jours dès qu’une instance est connectée et que les notifications sont autorisées, même sans sauvegarde automatique ; pour l’arrêter, coupe les notifications de Planar ou déconnecte l’instance |
| Partage entre amis | Vols chiffrés sur le téléphone, jetons aléatoires et identifiant aléatoire du partage, vers le relais indiqué dans le lien (`relay.flyplanar.app`, sauf si tu en choisis un autre) |
| Statut du vol d’un ami | Numéro, date et aéroports de ce vol vers ton propre fournisseur de statut ou ton instance. L’instance garde la réponse 7 jours, puis dans ses copies quotidiennes jusqu’à leur remplacement (3 jours par défaut). Elle compte les demandes de chaque compte par jour, sans noter pour quel vol, et n’ajoute pas ce vol aux tiens. Ouvrir la fiche de ce vol envoie les mêmes demandes que pour un des tiens (avion, vol précédent, météo) |
| Sauvegarde Planar | Lignes complètes des vols et tracés terminés, avec leurs points, résumé et échantillons de batterie, vers l’instance Planar que tu as choisie |

Les numéros, dates et aéroports d’un vol ainsi que les immatriculations peuvent révéler un contexte de voyage et être considérés comme des données personnelles lorsqu’ils sont reliés à une personne. Les API de statut utilisées par l’application exigent ces valeurs dans des URL GET ; Planar ne transmet pas de nom, d’adresse e-mail ni de position GNSS courante dans ces requêtes. Lorsqu’une surveillance distante est activée, Expo Notifications envoie aussi au service Expo l’identifiant de l’appareil, les identifiants de l’application et du projet, et le jeton natif nécessaires à l’inscription aux notifications.

Ces services tiers traitent les requêtes selon leurs propres conditions et règles de conservation. Planar ne contrôle pas les journaux réseau qu’ils peuvent garder.

Les fournisseurs intégrés utilisent des connexions HTTPS. Ton instance Planar aussi, sauf si tu acceptes, après un avertissement, de la joindre en HTTP ou avec un certificat que ton téléphone ne reconnaît pas. En HTTP, ce que tu échanges avec elle n’est pas chiffré par l’app. Si tu remplaces la source des cartes par une URL personnalisée, vérifie la sécurité du service choisi. Les clés de fournisseur, le jeton d’accès et l’adresse de ton instance Planar sont conservés dans le stockage sécurisé du système d’exploitation via Expo SecureStore : trousseau iOS ou stockage Android chiffré par Android Keystore. Ils sont envoyés uniquement au service configuré quand la fonctionnalité correspondante le demande. Sur iOS, les éléments du trousseau peuvent survivre à la désinstallation puis à la réinstallation de l’app avec le même identifiant ; efface-les dans Réglages → Statut des vols et Réglages → Instance Planar.

### Partage entre amis

Le partage est facultatif et commence seulement quand tu crées un lien ou que tu touches « Suivre ».

**Ce que ton ami reçoit :** tes vols passés et à venir avec leur date, leur numéro, leurs aéroports et, s’ils sont enregistrés, l’heure de départ et la durée. Tu peux garder un vol privé. Ton siège, ta réservation, ta position, tes tracés et les statuts reçus d’un fournisseur ne sont pas partagés. Le prénom que tu donnes à un ami reste sur ton téléphone.

**Ce que le relais garde :** des paquets chiffrés, l’identifiant aléatoire du partage, les empreintes SHA-256 des jetons et de l’invitation, la date d’expiration du lien tant qu’il n’a pas servi, le jour où ton ami a rejoint le partage, le jour du dernier passage de chacun et le nombre de mises à jour des paquets. La clé de lecture est dans le lien que tu envoies, dans une partie que les navigateurs ne transmettent pas : ni le relais ni son hébergement ne peuvent lire tes vols. Il ne connaît ni ton nom, ni ton adresse e-mail.

**Adresse IP :** le relais l’utilise en mémoire, sous forme d’empreinte, pour limiter les abus. Il ne l’enregistre pas et ne l’écrit dans aucun journal. Le relais est derrière Cloudflare, notre sous-traitant, qui voit l’adresse IP, l’heure, la taille des échanges et les jetons, et peut traiter ces données hors de l’Union européenne selon ses [engagements de protection des données](https://www.cloudflare.com/cloudflare-customer-dpa/).

**Durées :** un lien non utilisé expire après 7 jours. Quand l’un de vous arrête, les paquets sont effacés dès que le relais reçoit la demande (tout de suite, ou au retour du réseau) ; un partage dont l’un des deux téléphones n’est pas venu depuis un an s’arrête aussi. Dans tous les cas, l’identifiant, les empreintes et les dates du partage restent encore 60 jours pour prévenir l’autre téléphone. Sur le téléphone de ton ami, tes vols disparaissent à sa prochaine connexion, ou après 30 jours sans nouvelles du relais. Une capture d’écran faite avant ne peut pas être reprise.

**Les vols de tes amis** restent à part sur ton téléphone : ils n’entrent ni dans ton carnet, ni dans l’export, ni dans la sauvegarde sur une instance. La sauvegarde système du téléphone peut les contenir.

**Pour arrêter :** Vols → Amis → l’ami → « Retirer cet ami », ou Réglages → Mes données → tout effacer. Sans réseau, la demande est gardée et envoyée dès que possible. Si tu désinstalles l’app avant, l’accès de ton ami n’est pas coupé ; réinstalle Planar sur le même iPhone pour que l’app termine ces partages. Si tu changes de téléphone, les clés des partages peuvent ne pas suivre : l’app te le dit, et seul ton ami peut alors couper l’accès, en te retirant de ses amis.

Si toi ou ton ami choisissez un autre relais, c’est la personne qui l’héberge qui en est responsable.

### Conservation et suppression

Les traces restent dans le Carnet jusqu’à leur suppression. Les horaires réels, l’immatriculation, l’annulation et la trace d’un vol terminé sont gardés avec ce vol et sauvegardés avec lui sur ton instance. Les réponses de statut de vol sont conservées au plus 7 jours et les plans d’aéroport téléchargés peuvent être réutilisés pendant 30 jours. Quand tu supprimes un vol ou une trace précis, l’app met la demande en attente sur le téléphone et l’envoie à la prochaine synchronisation ; l’instance place alors l’élément dans sa corbeille, 30 jours par défaut selon sa configuration. Le reset « supprimer les vols et les traces » ou « tout effacer » vide la file locale sans supprimer les sauvegardes de l’instance. Les données déjà sauvegardées restent disponibles pour une récupération après reconnexion.

Une surveillance sur une instance Planar est supprimée quand l’instance reçoit un statut terminal ou une demande de suppression de l’app ; sans l’un ni l’autre, elle reste au plus 24 heures après l’heure d’arrivée prévue. Si le téléphone est hors ligne au moment de la suppression, Planar n’enregistre pas la demande de suppression de surveillance pour plus tard : l’instance peut garder la surveillance jusqu’à son expiration, au plus 24 heures après l’arrivée prévue. L’instance effectue au plus trois contrôles complémentaires, environ 30 minutes, 90 minutes et 3 heures après l’arrivée estimée, ou prévue si l’estimation manque.

Dans Réglages → Mes données, tu peux exporter un fichier JSON lisible contenant les vols, les tracés avec leurs points, les réglages non secrets et la version du format. La feuille de partage permet de choisir une destination ; Planar supprime son fichier temporaire après le partage. Les clés des fournisseurs ne sont jamais incluses.

Le même écran permet de supprimer les cartes hors ligne téléchargées sans supprimer les vols, de supprimer les vols, tracés et points sans supprimer les réglages ni la carte du monde intégrée, ou de tout effacer. L’effacement complet supprime aussi les réglages persistés, les clés du stockage sécurisé, les cartes téléchargées, les fichiers de suivi bruts et temporaires, le rapport de crash local, les notifications programmées et les données locales du widget et d’une activité en direct restante. Les bases de données de référence intégrées à l’app restent. Les sauvegardes de l’instance ne sont pas supprimées et peuvent être récupérées après une nouvelle connexion. Chaque suppression est définitive localement et ne peut pas commencer pendant un suivi en cours. Il termine aussi tes partages entre amis ; si le relais est injoignable, seuls l’adresse du relais, l’identifiant aléatoire et le jeton de chaque partage restent sur le téléphone, sans la clé de lecture, le temps de transmettre la demande.

L’effacement complet demande aussi à l’instance Planar configurée de supprimer les surveillances distantes, mais ne supprime pas les vols et les traces déjà sauvegardés. Si le réseau est indisponible, la demande de suppression de surveillance n’est pas mise en attente et l’instance peut garder la surveillance jusqu’à son expiration, au plus 24 heures après l’arrivée prévue ; l’administrateur de l’instance contrôle ses sauvegardes et journaux. Les données déjà copiées vers une destination de partage et les sauvegardes iCloud ou Google du téléphone ne sont pas supprimées par Planar. La suppression ou désinstallation de l’application ne supprime pas automatiquement les données sauvegardées sur l’instance distante ni les sauvegardes du système d’exploitation.

### Tes droits

MetrixMedia est responsable du traitement pour le relais `relay.flyplanar.app`. Il sert à fournir le partage que tu demandes et, pour les adresses IP, à protéger le service contre les abus (intérêt légitime). Nous ne vendons aucune donnée et n’en utilisons aucune pour la publicité.

Tu peux demander l’accès à tes données, leur rectification, leur effacement ou leur limitation, ou t’opposer à leur traitement, à l’adresse ci-dessous. Le relais ne sait pas qui tu es : pour retrouver un partage, il faut son identifiant, que seuls vos deux téléphones possèdent. Le plus rapide est de l’effacer depuis l’app. Tu peux aussi saisir la [CNIL](https://www.cnil.fr/fr/plaintes) ou l’autorité de ton pays.

Pour une instance Planar, c’est la personne qui l’héberge qui est responsable des données qu’elle contient.

### Permissions, publicité et contact

La localisation est utilisée pour le suivi que tu démarres. La caméra ou une image servent à lire une carte d’embarquement. Les notifications servent aux rappels locaux et, si une instance Planar est connectée, aux changements de tes vols à venir. Planar n’inclut pas de publicité ciblée ni d’outil d’analyse d’audience dans son code applicatif.

**Éditeur :** MetrixMedia.  
**Contact confidentialité :** [app@metrixmedia.fr](mailto:app@metrixmedia.fr)

## English

### In brief

Planar does not create an account. The only server we operate is the relay for sharing with friends: the app contacts it only if you share your flights or follow a friend’s, and it cannot read those flights. By default, flights, GNSS tracks, settings, sensor readings and downloaded maps stay on your phone. When you connect a Planar instance, automatic backup turns on by default and flights and completed tracks are sent to the instance you chose. You can turn it off in Settings → Planar instance. Your live GNSS position stays on your phone.

### Data stored on your phone

The app stores flights and airports you add, tracks and their summaries, settings, downloaded maps and, if enabled, raw sensor readings. Each track keeps its positions and, if the phone measures it, cabin pressure. Boarding passes are read locally from the camera, an image or Wallet; Planar does not upload their contents. Data stays until you delete it in the app. Your phone’s iCloud or Google backup may include it if system backup is enabled.

Airline logos are bundled with the app. They are displayed from local data and displaying them sends no data. Backed-up flights include their full local row, such as dates, airports, flight number, seat and available logbook fields. Completed tracks include their saved points, summary and battery samples. Simulated tracks and active tracking are excluded.

Location is used to display and record a track after you start tracking. Exported files leave the phone only when you choose a destination in the share sheet.

### Optional network requests

Configured providers and servers receive information needed for the requested feature. Like any network destination, they can see the connection’s IP address.

| Feature | Information sent |
|---|---|
| Usual-route lookup | Flight number to adsbdb |
| Flight status | Flight number, date and airports to the configured provider (AeroDataBox, FlightAware, AirLabs or your Planar instance); AeroDataBox and FlightAware keys use request headers, while AirLabs requires its key in the URL |
| METAR and TAF | Airport codes to AviationWeather.gov |
| ADS-B position of the tracked or incoming aircraft | Registration or an exact ICAO callsign to adsb.lol. If a recent status report has neither identifier, possible callsigns are built from the airline code and flight number; adsbdb receives only the airline code, and only when an IATA code must be resolved to ICAO. A FlightAware status disables this lookup. Planar compares the phone’s position with the ADS-B position on the device. ADS-B positions may be missing or stale; live positions are kept only in app memory and reused for up to 90 seconds. Once your flight is over, the aircraft’s ADS-B address is sent to adsb.lol to get the flight’s track, saved in your logbook (can be turned off in Settings → Flight status) |
| Search for a flight without its number, the aircraft’s previous flight and past flights | Airports and date, registration or flight identifier, number and date of past flights, to the status provider whose key you entered or your Planar instance, which asks its own and keeps the answer for 7 days. FlightAware is also asked for your key’s usage |
| Aircraft photos (off by default) | Aircraft registration of the flights you open, to Planespotters.net; the image is loaded directly from its servers and is not stored on the phone. Controlled in Settings → Display. |
| Airport diagrams | Airport coordinates to the configured Overpass server |
| Maps and terrain | Requests to the configured data source; terrain tile coordinates selected from the saved route appear in URLs, but the current GNSS position is not sent |
| Push monitoring | Expo token and flight details to your configured Planar instance, then Expo Push to deliver notifications. Automatic for each flight you add and for those of the next 7 days once an instance is connected and notifications are allowed, even without automatic backup; to stop it, turn off Planar’s notifications or disconnect the instance |
| Sharing with friends | Flights encrypted on the phone, random tokens and the random identifier of the share, to the relay named in the link (`relay.flyplanar.app`, unless you choose another) |
| Status of a friend’s flight | Number, date and airports of that flight to your own status provider or instance. The instance keeps the answer for 7 days, then in its daily copies until they are replaced (3 days by default). It counts each account’s requests per day, without recording for which flight, and does not add the flight to yours. Opening that flight’s page sends the same requests as for one of yours (aircraft, previous flight, weather) |
| Planar backup | Full flight rows and completed tracks, with their points, summary and battery samples, to the Planar instance you chose |

Flight numbers, dates and airports, and aircraft registrations, can reveal travel context and may be personal when linked to someone. The flight-status APIs used by the app require these values in GET URLs; Planar does not send a name, email address or current GNSS position in those requests. When remote monitoring is enabled, Expo Notifications also sends the device ID, application ID, project ID and native push token needed to register for notifications.

These third-party services process requests under their own terms and retention policies. Planar does not control any network logs they may keep.

Built-in providers use HTTPS connections. So does your Planar instance, unless you accept, after a warning, to reach it over HTTP or with a certificate your phone does not recognise. Over HTTP, what you exchange with it is not encrypted by the app. If you replace the map-data source with a custom URL, check the security of the service you choose. Provider keys, your instance access token and its URL are stored in the operating system’s secure storage through Expo SecureStore: the iOS Keychain or Android storage encrypted by Android Keystore. They are sent only to the configured service when the related feature needs them. On iOS, Keychain entries may survive uninstall and reinstall with the same app identifier; clear them in Settings → Flight status and Settings → Planar instance.

### Sharing with friends

Sharing is optional and starts only when you create a link or tap “Follow”.

**What your friend receives:** your past and upcoming flights with their date, number, airports and, if saved, departure time and duration. You can keep a flight private. Your seat, booking, position, tracks and any status received from a provider are not shared. The name you give a friend stays on your phone.

**What the relay keeps:** encrypted packets, the random identifier of the share, SHA-256 hashes of the tokens and of the invitation, the link’s expiry date until it is used, the day your friend joined, the day each of you last came and how many times the packets were updated. The key is in the link you send, in a part that browsers do not transmit: neither the relay nor its hosting can read your flights. It knows neither your name nor your email address.

**IP address:** the relay uses it in memory, as a keyed hash, to limit abuse. It does not store it or write it to any log. The relay is behind Cloudflare, our processor, which sees the IP address, the time, the size of exchanges and the tokens, and may process this data outside the European Union under its [data protection commitments](https://www.cloudflare.com/cloudflare-customer-dpa/).

**How long:** an unused link expires after 7 days. When either of you stops, the packets are erased as soon as the relay is told (at once, or when the phone is back online); a share that one of the two phones has not come back to for a year ends too. In every case, the identifier, hashes and dates of the share stay for 60 more days so that the other phone can be told. On your friend’s phone, your flights disappear the next time it connects, or after 30 days without news from the relay. A screenshot taken earlier cannot be taken back.

**Your friends’ flights** stay separate on your phone: they are not added to your logbook, to the export or to the backup on an instance. The phone’s own system backup may include them.

**To stop:** Flights → Friends → the friend → “Remove this friend”, or Settings → My data → erase everything. Without a connection, the request is kept and sent as soon as possible. If you uninstall the app first, your friend’s access is not ended; reinstall Planar on the same iPhone and the app will end those shares. If you change phones, the keys of the shares may not follow: the app tells you, and only your friend can then end the access, by removing you from their friends.

If you or your friend choose another relay, whoever hosts it is responsible for it.

### Retention and deletion

Tracks stay in the logbook until deleted. The real times, registration, cancellation and track of a finished flight are kept with that flight and backed up with it on your instance. Flight-status responses are kept for up to 7 days, and downloaded airport diagrams may be reused for 30 days. When you delete a specific flight or track, the app queues the request on the phone and sends it at the next sync; the instance then moves the record to its trash, 30 days by default according to its settings. Resetting “Delete flights and tracks” or “Erase everything” clears the local queue without deleting instance backups. Data already backed up stays available for restore after reconnecting.

A Planar instance deletes a watch after a terminal status or an app deletion request; without either, the watch remains for no more than 24 hours after scheduled arrival. If the phone is offline when deletion happens, Planar does not queue the watch deletion request for later: the instance may keep the watch until it expires, no more than 24 hours after scheduled arrival. The instance makes at most three follow-up checks, around 30 minutes, 90 minutes and 3 hours after estimated arrival, or scheduled arrival if no estimate is available.

In Settings → My data, you can export a readable JSON file containing flights, tracks with their points, non-secret settings and the format version. The share sheet lets you choose a destination; Planar deletes its temporary file after sharing. Provider keys are never included.

The same screen lets you delete downloaded offline maps without deleting flights, delete flights, tracks and points while keeping settings and the bundled world map, or erase everything. Full erasure also deletes persisted settings, secure-storage keys, downloaded maps, raw and temporary tracking files, the local crash report, scheduled notifications, and local widget data and any remaining Live Activity. Reference databases bundled with the app remain. Instance backups are not deleted and can be restored after reconnecting. Deletion is permanent on the phone and cannot start while tracking is in progress. It also ends your shares with friends; if the relay cannot be reached, only the relay’s address and the random identifier and token of each share, without the key that reads it, stay on the phone until the request gets through.

Full erasure also asks the configured Planar instance to delete remote watches, but does not delete flights and tracks already backed up there. If the network is unavailable, the watch deletion request is not queued and the instance may keep a watch until it expires, no more than 24 hours after scheduled arrival; the instance administrator controls its backups and logs. Data already copied to a share destination and the phone’s iCloud or Google backups are not deleted by Planar. Deleting or uninstalling the app does not automatically delete backed-up data on a remote instance or in an operating-system backup.

### Your rights

MetrixMedia is the controller for the relay `relay.flyplanar.app`. It is used to provide the sharing you ask for and, for IP addresses, to protect the service from abuse (legitimate interest). We sell no data and use none for advertising.

You can ask for access to your data, its correction, erasure or restriction, or object to its processing, at the address below. The relay does not know who you are: finding a share takes its identifier, which only your two phones have. Erasing it from the app is the quickest way. You can also complain to the [CNIL](https://www.cnil.fr/en) or to your country’s authority.

For a Planar instance, whoever hosts it is responsible for the data it holds.

### Permissions, advertising and contact

Location is used for tracking you start. The camera or a selected image is used to read a boarding pass. Notifications deliver local reminders and, if a Planar instance is connected, changes to your upcoming flights. Planar’s app code does not include targeted advertising or audience analytics.

**Publisher:** MetrixMedia.  
**Privacy contact:** [app@metrixmedia.fr](mailto:app@metrixmedia.fr)
