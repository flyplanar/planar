# Météo d’aérodrome et avion entrant

## AviationWeather.gov

La fiche vol demande le dernier METAR et le dernier TAF des codes ICAO de départ et d’arrivée à l’API officielle du U.S. Aviation Weather Center. Chaque aéroport donne deux requêtes parallèles (METAR et TAF) en HTTPS et JSON, avec un User-Agent Planar dédié. Les bulletins bruts sont gardés cinq minutes en mémoire pour éviter les appels répétés ; ils ne sont pas écrits dans SQLite. La carte montre d’emblée un résumé du METAR décodé ; le bulletin brut, le détail groupe par groupe et le TAF sont repliés dans un accordéon. Le service documente une limite de 100 requêtes par minute, recommande un User-Agent personnalisé et expose des données mondiales de METAR et TAF.

Le décodage présente les groupes usuels de vent, visibilité, temps présent, nuages, température, point de rosée et pression en langage clair. Le texte source n’est montré que dans l’accordéon, à côté de son décodage, et n’est pas présenté comme un bulletin officiel. Un METAR peut être incomplet ; l’absence de traduction d’un groupe n’efface pas le code d’origine côté fournisseur. Les valeurs sont informatives et ne remplacent ni les briefings ni les consignes officielles.

Les informations publiées par les serveurs du gouvernement fédéral américain sont généralement dans le domaine public, sauf annotation contraire. Aucune licence distincte n’est indiquée sur la page de l’API ; Planar crédite AviationWeather.gov et évite de laisser croire que le texte traduit est un produit officiel du gouvernement.

## adsb.lol

Quand la réponse du fournisseur de statut contient une immatriculation, la fiche du vol peut demander sa position au chemin `/v2/reg/{registration}`. Le résultat est gardé 90 secondes en mémoire et jamais écrit dans le carnet. La trace d’un vol terminé et le vol précédent de l’avion sont décrits dans [`vols-en-direct.md`](vols-en-direct.md). La position n’est affichée comme actuelle que si elle date de quinze minutes ou moins ; une position plus vieille est explicitement marquée comme périmée. Le service permet 500 requêtes quotidiennes par adresse IP sans clé et renvoie `429` quand cette limite est dépassée.

L’API est publiée sous Open Database License 1.0 (ODbL) ; l’écran Crédits attribue les données à adsb.lol. La couverture dépend des récepteurs au sol, les positions peuvent manquer ou être imprécises, et ce service n’est pas un système de contrôle aérien. Planar ne fusionne pas cette source avec les réponses FlightAware : lorsqu’un statut FlightAware est sélectionné, la position entrante reste désactivée pour ce rapport.

## Code

- `packages/shared/src/aviation-weather.ts` : décodage METAR/TAF, testé dans `aviation-weather.test.ts`.
- `packages/shared/src/aviation-weather-api.ts` : requêtes AWC et cache mémoire.
- `apps/mobile/src/components/flight/use-airport-weather.ts` et `weather-card.tsx` : chargement et carte de la fiche vol.
- `packages/shared/src/adsb-position.ts` (testé dans `adsb-position.test.ts`) et `apps/mobile/src/providers/incoming-aircraft.ts` : position adsb.lol et cache de 90 secondes.

## Sources officielles

- [Aviation Weather Center — Data API](https://aviationweather.gov/data/api/)
- [Aviation Weather Center — METAR/TAF data and format](https://aviationweather.gov/help/data/)
- [NOAA/NWS — use of government information](https://verification.nws.noaa.gov/services/public/disclaimer.aspx)
- [adsb.lol — API and limits](https://www.adsb.lol/docs/open-data/api)
- [adsb.lol — open API license and use cases](https://www.adsb.lol/docs/open-data/use-cases)
