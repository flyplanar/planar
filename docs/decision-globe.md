# Décision : globe du Carnet

**Date de vérification : 21 décembre 2026**  
**Contexte Expo :** `apps/mobile/package.json` utilise `expo ~58.1.4`. Les capacités ci-dessous ont été vérifiées dans la documentation Expo versionnée SDK 58.

## Décision

Construire le globe du Carnet avec **React Native Skia** et des formes Natural Earth embarquées et simplifiées. Garder MapLibre pour les cartes de vol et le contenu hors ligne déjà en place.

Les cartes natives d’Expo Maps ne satisfont pas le besoin d’un globe 3D identique sur iOS et Android. Un fond Apple ou Google ne convient pas non plus au fonctionnement hors ligne sans téléchargement de données cartographiques sous licence.

## Comparaison

| Option | iOS | Android | Globe 3D commun | Coût et configuration | Hors ligne |
| --- | --- | --- | --- | --- | --- |
| `expo-maps` / cartes natives | Apple Maps, iOS 17+ | Google Maps | Non | iOS sans clé dédiée. Android demande un projet Google Cloud, le SDK Maps activé, une clé API et un compte Cloud Billing actif. | Les données de fond ne peuvent pas être préchargées et conservées comme fond hors ligne par l’app. |
| MapKit JS dans une WebView | Possible, mais détour par le WebKit embarqué | Possible, MapKit JS fonctionne dans les navigateurs Android | Pas un choix fiable pour un globe natif homogène; Flyover et les options de caméra exposées ne correspondent pas au besoin multiplateforme | Jeton Apple requis, quotas journaliers, conditions MapKit JS | Les données Apple ne peuvent pas être mises en cache durablement; le service suppose une connexion. |
| Skia + Natural Earth | Même rendu natif | Même rendu natif | Oui, projection orthographique contrôlée par Planar | Pas de service cartographique ni de clé de fournisseur | Oui, géométrie embarquée dans l’app. |

## Motifs

### Expo Maps ne fournit pas le même globe sur les deux plateformes

Expo Maps 58 enveloppe **Apple Maps sur iOS** et **Google Maps sur Android**. Sa documentation iOS expose les types `STANDARD`, `HYBRID` et `IMAGERY`, ainsi qu’une élévation `REALISTIC` pour le rendu de terrain en 3D. Elle n’expose ni le type Flyover ni un réglage de globe. Les callbacks de marqueurs et de polylignes demandent iOS 18, mais ce n’est pas le blocage principal.

MapKit natif possède bien un mode Flyover qui affiche la Terre sur un globe, selon la présentation Apple de MapKit. Cette capacité native n’est pas présente dans l’API Expo Maps 58 documentée. Google Maps SDK Android documente une projection Mercator, avec une latitude limitée à environ 85° nord et sud; son panorama 3D n’est pas un globe orthographique utilisable comme globe de carnet.

### Clé, facturation et publication open source

Apple Maps n’exige aucune configuration supplémentaire dans Expo Maps. Pour Google Maps Android, Expo demande une clé API dans `android.config.googleMaps.apiKey`, restreinte par nom de package et empreinte SHA‑1. Cette clé doit donc être livrée dans l’application; les restrictions la protègent contre un usage hors de l’app mais ne la rendent pas secrète dans un dépôt ou un binaire publics.

La tarification Google actuelle indique que le SKU Maps SDK Android sans map ID est illimité et sans frais d’usage. Cependant, Google exige tout de même un compte Cloud Billing actif, y compris pour les SKU sans frais. Une consommation relevant d’un autre SKU peut être facturable. Cela ne satisfait pas strictement le cadrage « aucun compte de facturation obligatoire », même si la carte standard peut rester à 0 € d’usage.

### Cache, attribution et mode avion

Les conditions Apple interdisent le cache, le préchargement et le stockage des données Plans sauf cas temporaire et limité autorisé par la documentation. Les conditions Google interdisent le cache de contenu Maps sauf exceptions prévues par produit; l’interface doit aussi laisser visibles les attributions Google fournies par le SDK. Ces services ne peuvent donc pas servir de fond Planar durablement disponible hors connexion.

MapKit JS est bien annoncé comme utilisable sur Android via navigateur/WebView. Apple exige un jeton pour initialiser MapKit JS et publie des quotas quotidiens de 250 000 affichages de carte et 25 000 appels de service par adhésion au programme développeur. Ses conditions limitent aussi certains usages commerciaux sur matériel non Apple, dont le suivi d’actifs et la gestion de flotte. Indépendamment de ces limites, le cache Apple interdit et la dépendance au WebView rendent cette voie inadaptée au globe hors ligne.

### Données du globe

Natural Earth publie ses données raster et vectorielles dans le domaine public, utilisables et modifiables sans autorisation. Les continents du globe pourront donc être simplifiés et embarqués sous une forme JSON compacte. Ajouter une mention « Made with Natural Earth » dans l’écran Crédits reste souhaitable, bien qu’elle ne soit pas requise par la licence.

## Mise en œuvre retenue

1. Installer `@shopify/react-native-skia` avec `npx expo install`, conformément aux consignes Expo SDK 58, puis produire un build de développement avec le module natif.
2. Embarquer les contours Natural Earth 1:110m simplifiés en JSON compact.
3. Dessiner une projection orthographique, les routes réelles en arcs orthodromiques, les aéroports, un halo d’atmosphère et les variantes claire/sombre Planar.
4. Gérer rotation tactile, inertie et rotation lente au repos avec Gesture Handler et Reanimated déjà présents dans l’app.
5. Préserver MapLibre pour la vue détaillée et hors ligne en vol; le globe du Carnet reste un dessin local sans dépendance de fond cartographique réseau.

## Sources officielles

- [Expo SDK 58 — Expo Maps](https://docs.expo.dev/versions/v58.0.0/sdk/maps/) (plateformes, types de cartes, configuration de clé Android)
- [Expo — index de documentation `llms.txt`](https://docs.expo.dev/llms.txt)
- [Apple — WWDC 2015, What's New in MapKit](https://developer.apple.com/videos/play/wwdc2015/206/) (Flyover présenté sur un globe)
- [Apple — MapKit `MKMapView`](https://developer.apple.com/documentation/mapkit/mkmapview) (couches et vues disponibles)
- [Apple — Apple Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) (cache, affichage de l’attribution et limites de MapKit JS)
- [Apple — création d’un jeton MapKit JS](https://developer.apple.com/documentation/mapkitjs/creating-a-maps-token)
- [Apple — Maps on the Web](https://developer.apple.com/maps/web/) (plateformes et quotas MapKit JS)
- [Google — vue caméra Maps SDK Android](https://developers.google.com/maps/documentation/android-sdk/views) (projection Mercator et latitude)
- [Google — configurer une clé Maps SDK Android](https://developers.google.com/maps/documentation/android-sdk/get-api-key)
- [Google — usage et facturation Maps SDK Android](https://developers.google.com/maps/documentation/android-sdk/usage-and-billing)
- [Google — aperçu de facturation](https://developers.google.com/maps/billing-and-pricing/billing-overview) (compte Cloud Billing actif même pour les SKU sans frais)
- [Google — prix des services Maps](https://developers.google.com/maps/billing-and-pricing/pricing) (SKU Maps SDK sans frais d’usage)
- [Google — conditions Maps Platform](https://cloud.google.com/maps-platform/terms) (interdiction générale de mettre en cache le contenu Maps, sauf permission spécifique)
- [Natural Earth — conditions d’utilisation](https://www.naturalearthdata.com/about/terms-of-use/) (domaine public)
