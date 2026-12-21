# Décision : globe du Carnet

**Vérification : 21 décembre 2026**

## Apple Maps et `expo-maps`

La documentation Expo SDK 58 indique qu’`expo-maps` appelle Apple Maps sur iOS et Google Maps sur Android. Les composants et leurs options sont distincts. Expo documente les polylignes géodésiques sur les deux plateformes, mais n’expose pas de paramètre de projection globe. Apple MapKit propose des styles avec rendu 3D, mais les options `expo-maps` documentées portent sur le type de carte, le relief, les annotations et la caméra ; elles ne donnent pas un globe orthographique contrôlable commun aux deux plateformes.

MapKit natif est propre aux plateformes Apple : il n’existe pas comme SDK Android natif. MapKit JS peut être utilisé dans une page Web ou une WebView, dont Android, mais il demande un jeton créé depuis un compte Apple Developer. Apple publie un quota journalier gratuit de 250 000 initialisations de carte et 25 000 appels de service par adhésion au programme. L’Apple Developer Program License Agreement impose l’attribution Apple, interdit notamment de masquer ses mentions et limite fortement le stockage : les données cartographiques ne peuvent être mises en cache, préchargées ou conservées que temporairement et dans la mesure nécessaire à l’utilisation autorisée. Ce modèle ne convient pas à l’affichage hors ligne durable demandé.

## Google Maps

Le SDK Android couvert par `expo-maps` utilise la projection Mercator ; Google décrit explicitement son plan comme une caméra regardant une surface plane. Il fournit des polylignes géodésiques, mais pas le globe orthographique souhaité. Il faut un projet Google Cloud, activer le SDK, créer une clé API et lier le projet à un compte de facturation actif. Google précise que la facturation active reste requise même si l’usage reste dans un plafond mensuel sans frais. Les tuiles et autres contenus Google ne peuvent pas être préchargés, téléchargés en masse ni stockés hors des exceptions contractuelles. L’attribution Google Maps et celle de fournisseurs tiers doivent rester visibles.

Google propose aussi des SDK 3D natifs séparés pour iOS et Android, désormais GA. Ils ne sont pas les composants utilisés par `expo-maps`, demandent leurs propres clés et projets facturés, et leurs images cartographiques ne peuvent pas être téléchargées pour un usage hors ligne. La période de gratuité à 0 $ affichée sur la page de facturation s’est terminée le 13 novembre 2026. Même si ces SDK peuvent afficher des expériences photoréalistes en 3D, ils ne satisfont pas les exigences d’un rendu hors ligne, ouvert et sans compte payant obligatoire.

## Choix

Les solutions Apple/Google ne remplissent pas ensemble les critères du cahier des charges : même globe sur iOS et Android, rendu hors ligne, données réutilisables dans le dépôt et absence de compte de facturation obligatoire. Le Carnet utilisera donc un globe orthographique dessiné par Skia, avec les contours des terres Natural Earth 110m (domaine public), les tracés du carnet et les couleurs de route Planar. Ce rendu ne dépendra ni d’un service cartographique distant ni d’une clé fournisseur.

Natural Earth place ses données vectorielles et raster dans le domaine public. La mention « Made with Natural Earth » est facultative ; Planar la montrera tout de même dans **Réglages → Crédits et licences**, et conservera le lien vers les conditions de Natural Earth. Les contours Natural Earth 1:110m sont intégrés dans `apps/mobile/src/logbook/natural-earth-land.ts` à partir de la distribution GeoJSON publique ; le fichier compact ne contient que les anneaux extérieurs des polygones.

Le paquet Skia sera installé avec `npx expo install @shopify/react-native-skia`, selon la documentation Expo SDK 58. L’ajout est natif : un nouveau build de développement sera nécessaire pour le client de développement utilisé par le projet. Aucun build EAS ne sera lancé dans ce lot.

## Sources officielles

- [Expo SDK 58 — Maps](https://docs.expo.dev/versions/v58.0.0/sdk/maps/) : plateformes, paramètres, polylignes géodésiques et clé Google.
- [Apple Developer — Apple Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) : affichage, attribution, restrictions de stockage et de cache de Map Data.
- [Apple Developer — MapKit JS](https://developer.apple.com/documentation/mapkitjs) et [création d’un Maps token](https://developer.apple.com/documentation/mapkitjs/creating-a-maps-token) : accès Web multiplateforme et autorisation par jeton.
- [Apple Developer — quotas MapKit JS](https://developer.apple.com/maps/web/) : quotas journaliers publiés.
- [Google — vue et caméra Maps SDK Android](https://developers.google.com/maps/documentation/android-sdk/views) : projection Mercator.
- [Google — configuration Maps SDK Android](https://developers.google.com/maps/documentation/android-sdk/get-api-key) et [facturation](https://developers.google.com/maps/billing-and-pricing/billing-overview) : projet, clé API et compte de facturation actif.
- [Google — politiques et attributions Android](https://developers.google.com/maps/documentation/android-sdk/policies) : stockage, cache et mentions visibles.
- [Google — SDK 3D Android, facturation](https://developers.google.com/maps/documentation/maps-3d/android-sdk/usage-and-billing) et [SDK 3D iOS](https://developers.google.com/maps/documentation/maps-3d/ios-sdk/quick-reference) : portée, plateformes et échéance de gratuité.
- [Expo SDK 58 — Skia](https://docs.expo.dev/versions/v58.0.0/sdk/skia/) : version recommandée et installation.
- [Natural Earth — conditions d’utilisation](https://www.naturalearthdata.com/about/terms-of-use/) : domaine public et mention facultative.
