import { isDateString, localDateString, parseFlightNumber } from '@planar/shared';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AirportPicker } from '@/components/airport-picker';
import { AppText, PrimaryButton } from '@/components/ui';
import type { AirportRow } from '@/db/airports';
import { createFlight, getFlight } from '@/db/flights';
import { autoPrepare } from '@/packs/run';
import { requestReminderPermission, syncReminders } from '@/notifications/reminders';
import { findRoute } from '@/providers/route-lookup';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

function Field({
  label,
  error,
  ...input
}: React.ComponentProps<typeof TextInput> & { label: string; error?: string | null }) {
  const { colors } = useTheme();
  return (
    <View style={styles.block}>
      <AppText variant="caption" muted>
        {label}
      </AppText>
      <TextInput
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        {...input}
      />
      {error ? (
        <AppText variant="caption" style={{ color: colors.danger }} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export default function AddFlightScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [number, setNumber] = useState('');
  const [date, setDate] = useState(localDateString(new Date()));
  const [seat, setSeat] = useState('');
  const [departure, setDeparture] = useState<AirportRow | null>(null);
  const [arrival, setArrival] = useState<AirportRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ busy: boolean; note: string | null }>({ busy: false, note: null });

  const parsedNumber = number.trim() ? parseFlightNumber(number) : null;
  const numberError = number.trim() && !parsedNumber ? t('flights.invalidFlightNumber') : null;
  const dateError = isDateString(date) ? null : t('flights.invalidDate');
  const sameAirport = departure && arrival && departure.id === arrival.id ? t('flights.sameAirport') : null;
  const canSave = !!departure && !!arrival && !numberError && !dateError && !sameAirport && !saving;

  const fillRoute = async () => {
    setLookup({ busy: true, note: null });
    try {
      const found = await findRoute(number);
      if (!found) return setLookup({ busy: false, note: t('flights.routeNotFound') });
      if (found.departure) setDeparture(found.departure);
      if (found.arrival) setArrival(found.arrival);
      const missing = !found.departure || !found.arrival;
      setLookup({
        busy: false,
        note: missing
          ? t('flights.routeMissingAirport')
          : t('flights.routeFound', { airline: found.route.airline?.name ?? found.route.callsign }),
      });
    } catch (e) {
      setLookup({ busy: false, note: t('flights.routeError', { message: e instanceof Error ? e.message : String(e) }) });
    }
  };

  const save = async () => {
    if (!departure || !arrival || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      const id = Crypto.randomUUID();
      await createFlight({
        id,
        carrier: parsedNumber?.carrier ?? null,
        number: parsedNumber?.number ?? null,
        departureDate: date,
        departure,
        arrival,
        seat: seat.trim() ? seat.trim().toUpperCase() : null,
      });
      router.dismiss();
      router.push({ pathname: '/flight/[id]', params: { id } });
      void requestReminderPermission().then((ok) => (ok ? syncReminders() : undefined));
      void getFlight(id).then((f) => (f ? autoPrepare(f) : undefined));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Field
          label={t('flights.flightNumber')}
          value={number}
          onChangeText={setNumber}
          placeholder={t('flights.flightNumberPlaceholder')}
          autoCapitalize="characters"
          autoCorrect={false}
          error={numberError}
        />
        {parsedNumber ? (
          <View style={styles.lookup}>
            <Pressable accessibilityRole="button" onPress={() => void fillRoute()} disabled={lookup.busy} hitSlop={8}>
              <AppText style={{ color: colors.accent }}>{lookup.busy ? t('flights.routeSearching') : t('flights.findRoute')}</AppText>
            </Pressable>
            {lookup.note ? (
              <AppText variant="caption" muted accessibilityLiveRegion="polite">
                {lookup.note}
              </AppText>
            ) : null}
        <AirportPicker label={t('flights.departure')} value={departure} onChange={setDeparture} />
        <AirportPicker label={t('flights.arrival')} value={arrival} onChange={setArrival} />
        {sameAirport ? <AppText style={{ color: colors.danger }}>{sameAirport}</AppText> : null}
        <Field label={t('flights.date')} value={date} onChangeText={setDate} placeholder={t('flights.datePlaceholder')} keyboardType="numbers-and-punctuation" error={dateError} />
          </View>
        ) : null}
        <Field label={t('flights.seat')} value={seat} onChangeText={setSeat} placeholder={t('flights.seatPlaceholder')} autoCapitalize="characters" autoCorrect={false} />
        {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
        <PrimaryButton label={t('flights.save')} disabled={!canSave} onPress={() => void save()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  block: { gap: spacing.sm },
  lookup: { gap: spacing.xs, marginTop: -spacing.sm },
  input: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 17 },
});
