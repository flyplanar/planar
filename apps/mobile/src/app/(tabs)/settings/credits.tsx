import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking } from 'react-native';
import { SettingsIntro, SettingsLinkRow, SettingsList, SettingsSection } from '@/components/kit/settings-list';
import { DESNZ_2026_URL, NOAA_SOLAR_URL, OGL_V3_URL } from '@planar/stats';

const SOURCES = [
  { title: 'credits.projectTitle', body: 'credits.projectBody', url: 'https://github.com/metrixmedia/planar' },
  { title: 'credits.mapTitle', body: 'credits.mapBody', url: 'https://www.openstreetmap.org/copyright' },
  { title: 'credits.airportsTitle', body: 'credits.airportsBody', url: 'https://ourairports.com/data/' },
  { title: 'credits.routesTitle', body: 'credits.routesBody', url: 'https://github.com/mrjackwills/adsbdb' },
  { title: 'credits.statusTitle', body: 'credits.statusBody', url: 'https://aerodatabox.com/terms/' },
  { title: 'credits.weatherTitle', body: 'credits.weatherBody', url: 'https://aviationweather.gov/data/api/' },
  { title: 'credits.terrainTitle', body: 'credits.terrainBody', url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' },
  { title: 'credits.poiNaturalEarthTitle', body: 'credits.poiNaturalEarthBody', url: 'https://www.naturalearthdata.com/about/terms-of-use/' },
  { title: 'credits.poiGeoNamesTitle', body: 'credits.poiGeoNamesBody', url: 'https://www.geonames.org/export/' },
  { title: 'credits.countriesTitle', body: 'credits.countriesBody', url: 'https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/' },
  { title: 'credits.timezoneTitle', body: 'credits.timezoneBody', url: 'https://github.com/photostructure/tz-lookup/blob/main/LICENSE' },
  { title: 'credits.emissionsTitle', body: 'credits.emissionsBody', url: DESNZ_2026_URL },
  { title: 'credits.oglTitle', body: 'credits.oglBody', url: OGL_V3_URL },
  { title: 'credits.solarTitle', body: 'credits.solarBody', url: NOAA_SOLAR_URL },
  { title: 'credits.adsbTitle', body: 'credits.adsbBody', url: 'https://www.adsb.lol/docs/open-data/api' },
] as const;

/**
 * Notices that the bundled libraries and fonts require in the app's documentation. Copyright
 * lines are quoted from each LICENSE file and stay untranslated; the link opens the full text.
 */
const SOFTWARE = [
  {
    name: 'MapLibre Native',
    use: 'credits.maplibreNativeUse',
    notice: '© 2021 MapLibre contributors\n© 2018–2021 MapTiler.com\n© 2014–2020 Mapbox',
    license: 'BSD 2-Clause License',
    url: 'https://github.com/maplibre/maplibre-native/blob/main/LICENSE.md',
  },
  {
    name: 'MapLibre React Native',
    use: 'credits.maplibreReactNativeUse',
    notice: '© 2022 MapLibre contributors\n© 2015–2020 Mapbox',
    license: 'MIT License',
    url: 'https://github.com/maplibre/maplibre-react-native/blob/main/LICENSE.md',
  },
  {
    name: 'Protomaps Basemaps',
    use: 'credits.basemapsUse',
    notice: '© 2019–2023 Protomaps LLC, Kelso Cartography',
    license: 'BSD 3-Clause License',
    url: 'https://github.com/protomaps/basemaps/blob/main/LICENSE.md',
  },
  {
    name: 'Noto Sans',
    use: 'credits.notoUse',
    notice: '© 2022 The Noto Project Authors (https://github.com/notofonts)',
    license: 'SIL Open Font License 1.1',
    url: 'https://github.com/protomaps/basemaps-assets/blob/main/fonts/OFL.txt',
  },
  {
    name: 'React Native Skia',
    use: 'credits.skiaUse',
    notice: 'Copyright 2026-present, William Candillon\nCopyright 2021-2026, Shopify Inc.',
    license: 'MIT License',
    url: 'https://github.com/Shopify/react-native-skia/blob/main/LICENSE.md',
  },
] as const;

export default function CreditsScreen() {
  const { t } = useTranslation();
  const [opening, setOpening] = useState(false);

  const openSource = async (url: string) => {
    if (opening) return;
    setOpening(true);
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(t('credits.linkError'));
    } finally {
      setOpening(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: t('settings.creditsTitle') }} />
      <SettingsList>
        <SettingsIntro text={t('credits.intro')} />
        <SettingsSection title={t('credits.sourcesTitle')}>
          {SOURCES.map((source) => (
            <SettingsLinkRow
              key={source.title}
              title={t(source.title)}
              lines={[t(source.body)]}
              accessibilityLabel={t('credits.openSource', { source: t(source.title) })}
              disabled={opening}
              onPress={() => void openSource(source.url)}
            />
          ))}
        </SettingsSection>
        <SettingsSection title={t('credits.softwareTitle')} footer={t('credits.softwareIntro')}>
          {SOFTWARE.map((item) => (
            <SettingsLinkRow
              key={item.name}
              title={item.name}
              lines={[t(item.use), item.notice, item.license]}
              accessibilityLabel={t('credits.openLicense', { name: item.name })}
              disabled={opening}
              onPress={() => void openSource(item.url)}
            />
          ))}
        </SettingsSection>
      </SettingsList>
    </>
  );
}
