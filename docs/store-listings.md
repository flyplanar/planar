# Fiches de store — Planar

Textes préparés pour l’App Store et Google Play. Les champs respectent les limites publiées par les stores : nom 30 caractères, sous-titre Apple 30 caractères, mots-clés Apple 100 octets, texte promotionnel Apple 170 caractères, courte description Play 80 caractères et descriptions complètes 4 000 caractères.

## Français

### App Store

- **Nom :** Planar Air
- **Sous-titre :** Cartes hors ligne et carnet
- **Texte promotionnel :** Prépare ton prochain vol, suis ta trace sans réseau et retrouve l’année sur un globe hors ligne.
- **Mots-clés :** `aviation,vol,horsligne,carte,carnet,GNSS,AGL,suivi,aéroport`

### Google Play

- **Nom :** Planar
- **Description courte :** Prépare ta route, télécharge tes cartes et garde ton carnet de vol hors ligne.

### Description complète (les deux stores)

Planar t’accompagne de la préparation du vol au carnet. Enregistre tes vols à venir, vérifie le trajet et prépare les cartes pour les consulter sans réseau. Quand tu connectes une instance Planar, la sauvegarde automatique de tes vols et de tes tracés terminés est activée par défaut ; tu peux la désactiver dans les réglages de l’instance.

**Pendant le vol**

- Affiche ta route, ta position GNSS, la distance restante et l’heure d’arrivée estimée.
- Consulte la carte et les plans d’aéroport enregistrés sur le téléphone, même en mode avion.
- Suis vitesse, altitude et vitesse verticale dans une vue instruments. L’AGL est affichée quand la hauteur GNSS et le relief utilisent un référentiel vertical compatible.

**Dans le Carnet**

- Retrouve tes traces et tes vols importés sur un globe hors ligne.
- Consulte les distances, durées, aéroports, pays et statistiques annuelles.
- Importe des fichiers GPX, KML ou CSV et partage un récapitulatif annuel en texte ou en image.

**Avant le départ**

Ajoute un vol manuellement ou importe les données d’une carte d’embarquement. Les statuts, la météo d’aéroport et l’avion entrant sont des services en ligne facultatifs, selon le fournisseur configuré.

La position GNSS en direct reste sur le téléphone. Par défaut, tes vols et tes tracés aussi. Après connexion à une instance Planar, la sauvegarde automatique de ces données est activée par défaut ; tu peux la désactiver dans **Réglages → Instance Planar**. Les détails sont dans **Réglages → Données et confidentialité** et dans la politique de confidentialité.

Planar est un outil d’information et de divertissement, pas un instrument de navigation ou de sécurité aérienne. Les estimations dépendent des capteurs du téléphone, des données disponibles et de leur fraîcheur.

## English

### App Store

- **Name:** Planar Air
- **Subtitle:** Offline maps and flight log
- **Promotional text:** Plan your next flight, record your route without a network, then revisit the year on an offline globe.
- **Keywords:** `aviation,flight,offline,map,logbook,GNSS,AGL,tracker,airport`

### Google Play

- **Name:** Planar
- **Short description:** Plan your route, save offline maps and keep a private flight log.

### Full description (both stores)

Planar takes you from flight preparation to your logbook. Save upcoming flights, check the route and prepare maps to use without a network. When you connect a Planar instance, automatic backup of flights and completed tracks is on by default; you can turn it off in instance settings.

**During a flight**

- See your route, GNSS position, remaining distance and estimated arrival time.
- Open saved maps and airport diagrams on your phone, including in airplane mode.
- Follow speed, altitude and vertical speed in an instrument view. AGL is shown when GNSS height and terrain use compatible vertical references.

**In your logbook**

- Explore recorded tracks and imported flights on an offline globe.
- Review distance, duration, airports, countries and yearly statistics.
- Import GPX, KML or CSV files and share a yearly recap as text or an image.

**Before departure**

Add a flight manually or import boarding pass details. Flight status, airport weather and incoming aircraft are optional online services, depending on your selected provider.

Your live GNSS position stays on your phone. By default, your flights and tracks do too. After you connect a Planar instance, automatic backup of this data is on by default; you can turn it off in **Settings → Planar instance**. See **Settings → Data and privacy** and the privacy policy for details.

Planar is an information and entertainment tool, not an instrument for navigation or aviation safety. Estimates depend on phone sensors, available data and how recently it was updated.

## Captures à produire

Les captures doivent venir de l’interface réellement installée, avec des données de démonstration et sans logo de compagnie. Prévoir des versions FR et EN pour les images contenant du texte :

1. Préparation du vol et cartes hors ligne prêtes.
2. Vue Carte en vol sur CDG–NCE avec route et AGL (capturée depuis un build de debug, où la simulation reste disponible).
3. Instruments en vol : vitesse, altitude, cap et phase.
4. Carnet avec globe et routes de l’année.
5. Fiche du vol avec météo, statut et source clairement visible.
6. Récapitulatif annuel partageable.

Il reste à capturer et relire ces écrans sur un appareil iOS et Android ; aucun appareil actif n’est disponible dans l’environnement de travail.

## Visuel de fonctionnalité Google Play

Le visuel de fonctionnalité est prêt en variantes FR et EN :

- [Français](../apps/mobile/assets/store/google-play-feature-graphic-fr.png)
- [English](../apps/mobile/assets/store/google-play-feature-graphic-en.png)

Chaque fichier est un PNG RGB opaque de 1024 × 500 px. Le graphisme reprend le bleu et les accents de Planar, avec un globe et une route stylisée. Il ne contient pas de fausse capture d’écran ni de logo tiers. Texte alternatif FR : « Planar, cartes hors ligne, suivi de vol et carnet autour d’un globe avec une route. » Texte alternatif EN : “Planar, offline maps, flight tracking and a logbook around a globe and flight route.”

## Préremplissage App Privacy et Data safety

Cette grille prépare la vérification dans App Store Connect et Play Console ; elle ne remplace pas les réponses du compte éditeur. Apple demande de déclarer les données que l’app ou ses partenaires peuvent conserver au-delà du traitement en temps réel ; Play demande aussi de décrire la collecte, le partage, la sécurité et les suppressions. Vérifie les pratiques de chaque fournisseur avant de soumettre. Références : [Apple — détails de confidentialité](https://developer.apple.com/app-store/app-privacy-details/) et [Google Play — Data safety](https://support.google.com/googleplay/android-developer/answer/10787469).

| Flux | Données observées dans le code | Usage | Point à confirmer avant déclaration |
|---|---|---|---|
| Suivi GNSS et capteurs | Position, altitude, vitesse et pression traitées et enregistrées sur le téléphone. | Fonctionnement du suivi et du Carnet. | La position en direct n’est envoyée à aucun serveur. Les tracés terminés contiennent des positions précises et partent vers l’instance choisie quand une instance est connectée (ligne « Sauvegarde Planar »). Le calcul d’écart entre GPS et position ADS-B est local ; les coordonnées ADS-B restent éphémères. Décider de la déclaration de localisation avec la ligne « Sauvegarde Planar » : l’éditeur n’a pas accès à cette instance, mais Google Play compte tout envoi hors du téléphone. |
| Recherche et statut d’un vol | Numéro, date, aéroports, et clé API vers le fournisseur choisi. En suivi réel, le code compagnie et le numéro servent aussi à construire des indicatifs ; adsbdb reçoit seulement le code compagnie, et uniquement si un code IATA doit être converti en ICAO. | Fonctionnalité de statut, aide à la saisie et recherche ADS-B exacte. | Confirmer si adsbdb, AeroDataBox, FlightAware ou AirLabs gardent les requêtes ou les journaux au-delà du traitement en temps réel. Les réponses affichées et certains instantanés locaux ont leur durée distincte dans la politique. |
| Météo, plans et cartes | Codes d’aéroport ou coordonnées d’aéroport, requêtes de tuiles, relief et source personnalisée. | Fonctionnalité de carte et météo. | Confirmer les pratiques des hôtes utilisés et la sécurité de toute source de cartes personnalisée. Les services intégrés sont contactés en HTTPS. |
| Position d’avion ADS-B | Immatriculation ou indicatif ICAO exact vers adsb.lol ; aucun GPS du téléphone. Positions gardées uniquement dans la mémoire de l’app, jamais enregistrées, réutilisées au plus 90 secondes. | Montrer la position ADS-B et la comparer localement à celle du téléphone. | Vérifier les journaux et la durée de conservation publiés par adsb.lol, ainsi que l’absence d’usage publicitaire ou de suivi inter-apps. La donnée peut être absente ou périmée. |
| Photos d’avions (désactivées par défaut) | Immatriculation vers Planespotters.net, puis chargement direct de l’image. | Montrer l’avion du vol ouvert. | Vérifier la durée de conservation de leurs journaux. Ne pas utiliser ces photos dans les captures des stores : elles appartiennent à leurs photographes. |
| Surveillance de vols et push | Jeton Expo et détails du vol conservés par l’instance Planar configurée, puis transmis au service Expo Push pour acheminer la notification. | Notifications de changements de porte, terminal, retard et statut. | À traiter comme un identifiant d’installation potentiel et des détails de vol. Confirmer la durée des journaux de l’instance/Expo, les conditions d’usage et la relation de partage avant de choisir les catégories et l’option « liée à l’utilisateur ». |
| Partage entre amis (facultatif) | Vols chiffrés de bout en bout, jetons aléatoires, identifiant de partage, vers le relais. MetrixMedia exploite `relay.flyplanar.app`, derrière Cloudflare. Adresse IP utilisée en mémoire, non enregistrée. | Montrer ses vols à un ami. | Le relais ne peut pas lire les vols : Apple ne compte comme « collectées » que les données auxquelles l’éditeur ou ses partenaires peuvent accéder. Les identifiants aléatoires de partage restent gardés : déclarer « Autres données », fonctionnalité de l’app, sans suivi. |
| Sauvegarde Planar | Lignes complètes des vols, traces terminées, points, résumés et échantillons de batterie envoyés à l’instance choisie ; les traces simulées et le suivi en cours sont exclus. | Sauvegarde et récupération demandées par la personne, ou sauvegarde automatique activée. | Déclarer ce transfert vers le serveur choisi par la personne, sa conservation et la corbeille configurée sur cette instance. Le reset local ne supprime pas ces sauvegardes. |
| Publicité et analytique | Aucun SDK publicitaire ciblé ou d’analytique d’audience n’est déclaré dans le code applicatif. | Aucun. | Vérifier les dépendances natives intégrées et les politiques de tous les partenaires avant de répondre « aucun suivi ». |

### Contrôles de soumission à faire dans les consoles

- Apple : ne pas cocher « aucune donnée collectée » avant d’avoir vérifié la rétention des fournisseurs, de l’instance choisie et du service Expo Push. Les numéros de vol, routes, tracés et jetons ne correspondent pas forcément à une seule catégorie ; comparer leur traitement aux choix qui apparaissent dans App Store Connect, puis indiquer les finalités réelles (principalement fonctionnalité de l’app).
- Google Play : déclarer les catégories et finalités correspondant aux pratiques des partenaires, l’envoi des vols et tracés à l’instance choisie et du jeton push à Expo, le chiffrement en transit et les moyens de suppression. Les réponses dépendent de la configuration de l’instance et de la source de données.
- Dans les deux stores : confirmer l’association à l’utilisateur ou à l’appareil, la présence de collecte/partage, et la suppression effective sur chaque serveur. L’absence de compte Planar ne suffit pas à conclure qu’un jeton push ou une requête n’est pas associé à une installation.
- Publication : ajouter l’URL publique de la politique aux fiches et un lien accessible depuis **Réglages → Données et confidentialité**. La politique a toujours besoin de la raison sociale de l’éditeur, d’un contact et d’une publication web accessible.

## Éléments bloquants avant soumission

- **Source des packs :** réglé. Les téléchargements viennent des releases du dépôt public `flyplanar/data`.
- **Politique et identité :** réglé. La politique est publiée sur <https://flyplanar.app/privacy/> et la page d’aide sur <https://flyplanar.app/support/>, avec leurs versions anglaises sous `/en/`.
- **Fiche App Store :** les textes sont dans `apps/mobile/store.config.json` ; `eas metadata:push` les envoie. Le contact de revue (nom, e-mail, téléphone) se renseigne dans App Store Connect.
- **Captures :** produire et relire les images FR et EN depuis un build installé sur iOS et Android ; aucun simulateur ou appareil utilisable n’est disponible dans cet environnement.
- **Widgets iOS :** créer et enregistrer le groupe App Group `group.fr.metrixmedia.planar` dans le compte Apple avant le build de publication.
- **Déclarations de confidentialité :** confirmer la rétention des fournisseurs et du service Expo Push avant de finaliser App Privacy et Data safety dans les consoles.
- **Build EAS :** utiliser le projet d’app `apps/mobile` et son `eas.json` : `cd apps/mobile && npx eas-cli@latest build --profile production --platform all`. Le `eas.json` de la racine a des profils différents ; le hook de post-install est déclaré dans le `package.json` de l’app.

## Références de limites

- [Expo SDK 58 — configuration de l’app](https://docs.expo.dev/versions/v58.0.0/config/app/) : icône iOS, icône adaptative Android et options de lancement.
- [Expo SDK 58 — Splash Screen](https://docs.expo.dev/versions/v58.0.0/sdk/splash-screen/) : configuration de l’écran de lancement.
- [Expo — eas.json](https://docs.expo.dev/build/eas-json/) : profils `preview` et `production`.
- [Apple — créer une page produit](https://developer.apple.com/app-store/product-page/)
- [Apple — informations de l’app](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/)
- [Google Play — créer et configurer une app](https://support.google.com/googleplay/android-developer/answer/9859152)
- [Google Play — bonnes pratiques de fiche](https://support.google.com/googleplay/android-developer/answer/13393723)

## Justification App Transport Security (à coller dans les notes de vérification)

> Planar can connect to a server that the user hosts at home ("Planar instance"). Its address is typed by the user and may be an IP address or a private name reachable only through the local network or a VPN such as WireGuard or Tailscale, where a public certificate cannot always be obtained. `NSAllowsArbitraryLoads` is set for this server only: the app refuses any other plain HTTP request in its own code, shows a warning the user must accept first, and keeps App Transport Security on for its built-in providers through `NSExceptionDomains`.
