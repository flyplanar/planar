# Fiches de store — Planar

Textes préparés pour l’App Store et Google Play. Les champs respectent les limites publiées par les stores : nom 30 caractères, sous-titre Apple 30 caractères, mots-clés Apple 100 octets, texte promotionnel Apple 170 caractères, courte description Play 80 caractères et descriptions complètes 4 000 caractères.

## Français

### App Store

- **Nom :** Planar
- **Sous-titre :** Cartes hors ligne et carnet
- **Texte promotionnel :** Prépare ton prochain vol, suis ta trace sans réseau et retrouve l’année sur un globe hors ligne.
- **Mots-clés :** `aviation,vol,horsligne,carte,carnet,GNSS,AGL,simulation,aéroport`

### Google Play

- **Nom :** Planar
- **Description courte :** Prépare ta route, télécharge tes cartes et garde ton carnet de vol hors ligne.

### Description complète (les deux stores)

Planar t’accompagne de la préparation du vol au carnet. Enregistre tes vols à venir, vérifie le trajet et prépare les cartes pour les consulter sans réseau.

**Pendant le vol**

- Affiche ta route, ta position GNSS, la distance restante et l’heure d’arrivée estimée.
- Consulte la carte et les plans d’aéroport enregistrés sur le téléphone, même en mode avion.
- Suis vitesse, altitude et vitesse verticale dans une vue instruments. L’AGL est affichée quand la hauteur GNSS et le relief utilisent un référentiel vertical compatible.
- Lance une simulation pour découvrir l’écran En vol et enregistrer une trace de démonstration.

**Dans le Carnet**

- Retrouve tes traces et tes vols importés sur un globe hors ligne.
- Consulte les distances, durées, aéroports, pays et statistiques annuelles.
- Importe des fichiers GPX, KML ou CSV et partage un récapitulatif annuel en texte ou en image.

**Avant le départ**

Ajoute un vol manuellement ou importe les données d’une carte d’embarquement. Les statuts, la météo d’aéroport et l’avion entrant sont des services en ligne facultatifs, selon le fournisseur configuré.

La position GNSS reste sur le téléphone. Il n’y a pas de compte Planar. Les requêtes nécessaires aux services en ligne transmettent seulement les données décrites dans l’écran **Réglages → Données et confidentialité** et dans la politique de confidentialité.

Planar est un outil d’information et de divertissement, pas un instrument de navigation ou de sécurité aérienne. Les estimations dépendent des capteurs du téléphone, des données disponibles et de leur fraîcheur.

## English

### App Store

- **Name:** Planar
- **Subtitle:** Offline maps and flight log
- **Promotional text:** Plan your next flight, record your route without a network, then revisit the year on an offline globe.
- **Keywords:** `aviation,flight,offline,map,logbook,GNSS,AGL,simulation,airport`

### Google Play

- **Name:** Planar
- **Short description:** Plan your route, save offline maps and keep a private flight log.

### Full description (both stores)

Planar takes you from flight preparation to your logbook. Save upcoming flights, check the route and prepare maps to use without a network.

**During a flight**

- See your route, GNSS position, remaining distance and estimated arrival time.
- Open saved maps and airport diagrams on your phone, including in airplane mode.
- Follow speed, altitude and vertical speed in an instrument view. AGL is shown when GNSS height and terrain use compatible vertical references.
- Start a simulation to explore the In flight screen and save a demonstration track.

**In your logbook**

- Explore recorded tracks and imported flights on an offline globe.
- Review distance, duration, airports, countries and yearly statistics.
- Import GPX, KML or CSV files and share a yearly recap as text or an image.

**Before departure**

Add a flight manually or import boarding pass details. Flight status, airport weather and incoming aircraft are optional online services, depending on your selected provider.

Your GNSS position stays on your phone. Planar has no account system. Requests needed for online services send only the data described in **Settings → Data and privacy** and in the privacy policy.

Planar is an information and entertainment tool, not an instrument for navigation or aviation safety. Estimates depend on phone sensors, available data and how recently it was updated.

## Captures à produire

Les captures doivent venir de l’interface réellement installée, avec des données de démonstration et sans logo de compagnie. Prévoir des versions FR et EN pour les images contenant du texte :

1. Préparation du vol et cartes hors ligne prêtes.
2. Simulation sur CDG–NCE, vue Carte avec route et AGL.
3. Instruments en simulation, vitesse, altitude, cap et phase.
4. Carnet avec globe et routes de l’année.
5. Fiche du vol avec météo, statut et source clairement visible.
6. Récapitulatif annuel partageable.

Il reste à capturer et relire ces écrans sur un appareil iOS et Android ; aucun appareil actif n’est disponible dans l’environnement de travail.

## Références de limites

- [Expo SDK 58 — configuration de l’app](https://docs.expo.dev/versions/v58.0.0/config/app/) : icône iOS, icône adaptative Android et options de lancement.
- [Expo SDK 58 — Splash Screen](https://docs.expo.dev/versions/v58.0.0/sdk/splash-screen/) : configuration de l’écran de lancement.
- [Expo — eas.json](https://docs.expo.dev/build/eas-json/) : profils `preview` et `production`.
- [Apple — créer une page produit](https://developer.apple.com/app-store/product-page/)
- [Apple — informations de l’app](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/)
- [Google Play — créer et configurer une app](https://support.google.com/googleplay/android-developer/answer/9859152)
- [Google Play — bonnes pratiques de fiche](https://support.google.com/googleplay/android-developer/answer/13393723)
