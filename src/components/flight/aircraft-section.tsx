import type { AircraftPhoto, FlightStatusReport } from '@planar/shared';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flight/glyph';
import { formatFlightDate } from '@/components/format';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { AppText } from '@/components/ui';
import { earlierFlightsOn, type FlightRow } from '@/db/flights';
import { loadAircraftPhoto } from '@/providers/aircraft-photo';
import { useSettings } from '@/settings/store';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Tall portrait pictures are cropped rather than filling the sheet. */
const MIN_RATIO = 1.2;

/** The photo, its credit beside it, and a tap that opens its page: the terms of Planespotters. */
function PhotoRow({ registration }: { registration: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [result, setResult] = useState<{ registration: string; photo: AircraftPhoto | null } | null>(null);

  useEffect(() => {
    let active = true;
    // The photo is a bonus: offline or refused, the section simply goes without it.
    loadAircraftPhoto(registration)
      .then((photo) => active && setResult({ registration, photo }))
      .catch(() => active && setResult({ registration, photo: null }));
    return () => {
      active = false;
    };
  }, [registration]);

  const photo = result?.registration === registration ? result.photo : null;
  if (!photo) return null;
  return (
    <Pressable
      testID="aircraft-photo"
      onPress={() => void Linking.openURL(photo.pageUrl).catch(() => undefined)}
      accessibilityRole="link"
      accessibilityLabel={t('aircraftPhoto.label', { registration, photographer: photo.photographer })}
      accessibilityHint={t('aircraftPhoto.open')}
      style={({ pressed }) => (pressed ? styles.pressed : undefined)}
    >
      <Image
        // Their terms: an image is never kept once it is off the screen. The header keeps it out of
        // the system's own network cache, which cachePolicy does not cover.
        source={{ uri: photo.imageUrl, headers: { 'Cache-Control': 'no-store' } }}
        cachePolicy="none"
        contentFit="cover"
        transition={200}
        style={{ width: '100%', aspectRatio: Math.max(MIN_RATIO, photo.width / photo.height), backgroundColor: colors.surfaceMuted }}
      />
      <View style={styles.credit}>
        <AppText variant="caption" muted style={styles.flex}>
          {t('aircraftPhoto.credit', { photographer: photo.photographer })}
        </AppText>
        <Glyph ios="arrow.up.right" fallback="↗" size={12} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

/**
 * The aircraft operating the flight, with its photo once the user has asked for photos. Statuses are
 * only kept for a few days: after that, the aircraft is the one saved with the flight.
 */
export function AircraftSection({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const showPhotos = useSettings((s) => s.showAircraftPhotos);
  const setShowPhotos = useSettings((s) => s.setShowAircraftPhotos);
  const registration = report?.aircraft?.registration ?? flight.registration;
  const model = report?.aircraft?.modelName ?? flight.aircraft_type;
  const [found, setFound] = useState<{ registration: string; flights: FlightRow[] } | null>(null);
  useEffect(() => {
    if (!registration) return;
    let active = true;
    earlierFlightsOn(registration, flight)
      .then((flights) => active && setFound({ registration, flights }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [registration, flight]);
  const earlier = found && found.registration === registration ? found.flights : [];
  if (!model && !registration) return null;

  return (
    <SheetSection title={t('flightSheet.aircraft')} footer={registration && !showPhotos ? t('aircraftPhoto.consent') : undefined}>
      {registration && showPhotos ? <PhotoRow key="photo" registration={registration} /> : null}
      {model ? <SheetRow key="model" icon={{ ios: 'airplane', fallback: '✈' }} label={t('flightSheet.model')} value={model} /> : null}
      {registration ? (
        <SheetRow key="registration" icon={{ ios: 'number', fallback: '#' }} label={t('flightSheet.registration')} value={registration} />
      ) : null}
      {earlier[0] ? (
        <SheetRow
          key="earlier"
          icon={{ ios: 'clock.arrow.circlepath', fallback: '↺', color: colors.accent }}
          label={t('sameAircraft.title')}
          subtitle={t('sameAircraft.last', {
            count: earlier.length,
            date: formatFlightDate(earlier[0].departure_date, i18n.language),
            route: `${earlier[0].dep_code} → ${earlier[0].arr_code}`,
          })}
          chevron
          onPress={() => router.push({ pathname: '/logbook/flight/[id]', params: { id: earlier[0]!.id } })}
        />
      ) : null}
      {registration && !showPhotos ? (
        <SheetRow key="show" icon={{ ios: 'photo', fallback: '▣' }} label={t('aircraftPhoto.show')} tone="accent" onPress={() => setShowPhotos(true)} />
      ) : null}
    </SheetSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  credit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
});
