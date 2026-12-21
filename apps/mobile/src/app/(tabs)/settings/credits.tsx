import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SOURCES = [
  { title: 'credits.projectTitle', body: 'credits.projectBody', url: 'https://github.com/metrixmedia/planar' },
  { title: 'credits.mapTitle', body: 'credits.mapBody', url: 'https://www.openstreetmap.org/copyright' },
  { title: 'credits.airportsTitle', body: 'credits.airportsBody', url: 'https://ourairports.com/data/' },
  { title: 'credits.routesTitle', body: 'credits.routesBody', url: 'https://github.com/mrjackwills/adsbdb' },
  { title: 'credits.statusTitle', body: 'credits.statusBody', url: 'https://aerodatabox.com/terms/' },
  { title: 'credits.terrainTitle', body: 'credits.terrainBody', url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' },
  { title: 'credits.globeTitle', body: 'credits.globeBody', url: 'https://www.naturalearthdata.com/about/terms-of-use/' },
  { title: 'credits.poiNaturalEarthTitle', body: 'credits.poiNaturalEarthBody', url: 'https://www.naturalearthdata.com/about/terms-of-use/' },
  { title: 'credits.poiGeoNamesTitle', body: 'credits.poiGeoNamesBody', url: 'https://www.geonames.org/export/' },
  { title: 'credits.countriesTitle', body: 'credits.countriesBody', url: 'https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/' },
  { title: 'credits.timezoneTitle', body: 'credits.timezoneBody', url: 'https://github.com/photostructure/tz-lookup/blob/main/LICENSE' },
  { title: 'credits.weatherTitle', body: 'credits.weatherBody', url: 'https://aviationweather.gov/data/api/' },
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
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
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
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        <AppText muted>{t('credits.intro')}</AppText>
        {SOURCES.map((source) => (
          <Card key={source.title} style={styles.card}>
            <AppText variant="headline" accessibilityRole="header">
              {t(source.title)}
            </AppText>
            <AppText muted>{t(source.body)}</AppText>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('credits.openSource', { source: t(source.title) })}
              disabled={opening}
              onPress={() => void openSource(source.url)}
              hitSlop={8}
            >
              <AppText style={{ color: colors.accent }}>{t('credits.openSourceLink')}</AppText>
            </Pressable>
          </Card>
        ))}
        <AppText variant="headline" accessibilityRole="header" style={styles.section}>
          {t('credits.softwareTitle')}
        </AppText>
        <AppText muted>{t('credits.softwareIntro')}</AppText>
        {SOFTWARE.map((item) => (
          <Card key={item.name} style={styles.card}>
            <AppText variant="headline" accessibilityRole="header">
              {item.name}
            </AppText>
            <AppText muted>{t(item.use)}</AppText>
            <AppText variant="caption">{item.notice}</AppText>
            <AppText variant="caption" muted>
              {item.license}
            </AppText>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('credits.openLicense', { name: item.name })}
              disabled={opening}
              onPress={() => void openSource(item.url)}
              hitSlop={8}
            >
              <AppText style={{ color: colors.accent }}>{t('credits.openLicenseLink')}</AppText>
            </Pressable>
          </Card>
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.sm },
  section: { marginTop: spacing.lg },
});
