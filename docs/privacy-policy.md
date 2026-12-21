---
title: Planar — politique de confidentialité
---

# Politique de confidentialité — Planar

Dernière mise à jour : 21 décembre 2026

> **Préparation avant publication :** renseigner la dénomination légale de l’éditeur et son adresse de contact, puis publier cette page à une adresse publique. La page n’est pas encore publiée.

## Français

### En bref

Planar ne crée pas de compte et n’exploite pas de serveur central pour les données personnelles. Les vols, traces GNSS, réglages, relevés de capteurs et cartes téléchargées sont conservés sur le téléphone. Planar n’envoie pas la position GNSS courante à ses services.

### Données conservées sur le téléphone

L’application conserve les vols et les aéroports que tu ajoutes, les traces et leurs statistiques, les réglages, les cartes téléchargées et, si tu l’actives, les relevés GNSS et barométriques. Les cartes d’embarquement sont lues localement depuis la caméra, une image ou Wallet ; leur contenu n’est pas envoyé par Planar. Les données restent jusqu’à leur suppression dans l’application. Les sauvegardes iCloud ou Google du téléphone peuvent aussi en contenir si tu as activé la sauvegarde système.

La localisation sert à afficher et enregistrer la trace quand tu démarres le suivi. L’application ne transmet pas cette position. Les fichiers exportés ne quittent le téléphone que lorsque tu choisis une destination dans la feuille de partage.

### Requêtes réseau facultatives

Les fournisseurs et serveurs choisis reçoivent les informations nécessaires à la fonctionnalité demandée. Comme toute destination réseau, ils voient l’adresse IP de la connexion.

| Fonction | Informations envoyées |
|---|---|
| Recherche de trajet habituel | Numéro de vol vers adsbdb |
| Statut d’un vol | Numéro, date et aéroports vers le fournisseur configuré (AeroDataBox, FlightAware, AirLabs ou ton instance Planar) ; les clés AeroDataBox et FlightAware passent dans les en-têtes, tandis que l’API AirLabs exige sa clé dans l’URL |
| METAR et TAF | Codes d’aéroport vers AviationWeather.gov |
| Avion entrant | Immatriculation vers adsb.lol, sauf lorsque FlightAware fournit le statut |
| Plans d’aéroport | Coordonnées de l’aéroport vers le serveur Overpass configuré |
| Cartes et relief | Requêtes vers la source de données configurée ; les coordonnées des tuiles de relief choisies à partir de la route enregistrée figurent dans les URL, mais la position GNSS courante n’est pas envoyée |
| Surveillance par notifications | Jeton Expo et détails du vol vers l’instance Planar que tu as configurée, puis le service Expo Push pour l’envoi |

Les numéros, dates et aéroports d’un vol ainsi que les immatriculations peuvent révéler un contexte de voyage et être considérés comme des données personnelles lorsqu’ils sont reliés à une personne. Les API de statut utilisées par l’application exigent ces valeurs dans des URL GET; Planar ne transmet pas de nom, d’adresse e-mail ni de position GNSS courante dans ces requêtes. Lorsqu’une surveillance distante est activée, Expo Notifications envoie aussi au service Expo l’identifiant de l’appareil, les identifiants de l’application et du projet, et le jeton natif nécessaires à l’inscription aux notifications.

Ces services tiers traitent les requêtes selon leurs propres conditions et règles de conservation. Planar ne contrôle pas les journaux réseau qu’ils peuvent garder.

### Conservation et suppression

Les traces restent dans le Carnet jusqu’à leur suppression. Les réponses de statut de vol sont conservées au plus 7 jours et les plans d’aéroport téléchargés peuvent être réutilisés pendant 30 jours. Une surveillance sur une instance Planar s’arrête après l’arrivée ou lorsque l’application peut transmettre sa suppression. Si le réseau est indisponible, la suppression distante peut attendre ; les surveillances expirent après l’arrivée.

Tu peux supprimer les vols, traces et données locales depuis l’application. Pour une instance auto-hébergée, l’administrateur de cette instance contrôle les sauvegardes, journaux et données qu’elle conserve. La suppression ou désinstallation de l’application ne supprime pas automatiquement les données d’une instance distante ni les sauvegardes du système d’exploitation.

### Permissions, publicité et contact

La localisation est utilisée pour le suivi que tu démarres. La caméra ou une image servent à lire une carte d’embarquement. Les notifications peuvent servir aux rappels locaux et, si tu le choisis, aux changements d’un vol surveillé. Planar n’inclut pas de publicité ciblée ni d’outil d’analyse d’audience dans son code applicatif.

**Éditeur légal :** à renseigner avant publication.  
**Contact confidentialité :** à renseigner avant publication.

## English

### In brief

Planar does not create an account or operate a central server for personal data. Flights, GNSS tracks, settings, sensor readings and downloaded maps stay on your phone. Planar does not send your current GNSS position to its services.

### Data stored on your phone

The app stores flights and airports you add, tracks and their summaries, settings, downloaded maps and, if enabled, GNSS and barometric readings. Boarding passes are read locally from the camera, an image or Wallet; Planar does not upload their contents. Data stays until you delete it in the app. Your phone’s iCloud or Google backup may include it if system backup is enabled.

Location is used to display and record a track after you start tracking. The app does not transmit that position. Exported files leave the phone only when you choose a destination in the share sheet.

### Optional network requests

Configured providers and servers receive information needed for the requested feature. Like any network destination, they can see the connection’s IP address.

| Feature | Information sent |
|---|---|
| Usual-route lookup | Flight number to adsbdb |
| Flight status | Flight number, date and airports to the configured provider (AeroDataBox, FlightAware, AirLabs or your Planar instance); AeroDataBox and FlightAware keys use request headers, while AirLabs requires its key in the URL |
| METAR and TAF | Airport codes to AviationWeather.gov |
| Incoming aircraft | Registration to adsb.lol, except when FlightAware supplies status |
| Airport diagrams | Airport coordinates to the configured Overpass server |
| Maps and terrain | Requests to the configured data source; terrain tile coordinates selected from the saved route appear in URLs, but the current GNSS position is not sent |
| Push monitoring | Expo token and flight details to your configured Planar instance, then Expo Push to deliver notifications |

Flight numbers, dates and airports, and aircraft registrations, can reveal travel context and may be personal when linked to someone. The flight-status APIs used by the app require these values in GET URLs; Planar does not send a name, email address or current GNSS position in those requests. When remote monitoring is enabled, Expo Notifications also sends the device ID, application ID, project ID and native push token needed to register for notifications.

These third-party services process requests under their own terms and retention policies. Planar does not control any network logs they may keep.

### Retention and deletion

Tracks stay in the logbook until deleted. Flight-status responses are kept for up to 7 days, and downloaded airport diagrams may be reused for 30 days. A watch on a Planar instance ends after arrival or when the app can send its deletion request. If the network is unavailable, remote deletion may be delayed; watches expire after arrival.

You can delete flights, tracks and local data from the app. For a self-hosted instance, its administrator controls backups, logs and retained data. Deleting the app does not automatically delete data on a remote instance or in an operating-system backup.

### Permissions, advertising and contact

Location is used for tracking you start. The camera or a selected image is used to read a boarding pass. Notifications may deliver local reminders and, if enabled, changes to a watched flight. Planar’s app code does not include targeted advertising or audience analytics.

**Legal publisher:** to be completed before publication.  
**Privacy contact:** to be completed before publication.
