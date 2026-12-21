import { BcbpError, isDateString, localDateString, parseBoardingPass, parseFlightNumber, type BoardingPassLeg } from '@planar/shared';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AirportPicker } from '@/components/airport-picker';
import { AppText, PrimaryButton } from '@/components/ui';
import { importFromImage, importFromWalletPass, type ImportResult } from '@/boarding/import';
import { clearScannedPass, useScannedPass } from '@/boarding/store';
import { getAirportByIata, type AirportRow } from '@/db/airports';
import { createFlight, getFlight } from '@/db/flights';
import { syncNextFlightWidget } from '@/widgets/sync';
import { autoPrepare } from '@/packs/run';
import { requestReminderPermission, syncReminders } from '@/notifications/reminders';
import { findRoute } from '@/providers/route-lookup';
import { watchFlightOnInstance } from '@/providers/instance';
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
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [number, setNumber] = useState('');
  const [date, setDate] = useState(localDateString(new Date()));
  const [seat, setSeat] = useState('');
  const [departure, setDeparture] = useState<AirportRow | null>(null);
  const [arrival, setArrival] = useState<AirportRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ busy: boolean; note: string | null }>({ busy: false, note: null });

  const [passNote, setPassNote] = useState<string | null>(null);

  const applyLeg = async (leg: BoardingPassLeg) => {
    setNumber(`${leg.carrier} ${leg.flightNumber}`);
    setDate(leg.date);
    setSeat(leg.seat ?? '');
    const [dep, arr] = await Promise.all([getAirportByIata(leg.from), getAirportByIata(leg.to)]);
    // Clear a stale selection too: a missing airport must be picked again before saving.
    setDeparture(dep);
    setArrival(arr);
    setPassNote(
      dep && arr
        ? t('scan.applied', { from: leg.from, to: leg.to })
        : t('scan.appliedMissing', { codes: [!dep && leg.from, !arr && leg.to].filter(Boolean).join(', ') }),
    );
  };

  // Android alerts show at most three buttons: two legs per page, then "more" or cancel.
  const chooseLeg = (legs: BoardingPassLeg[], from: number) => {
    const perPage = Platform.OS === 'android' ? 2 : legs.length;
    const page = legs.slice(from, from + perPage);
    const more = from + perPage < legs.length;
    Alert.alert(
      t('scan.chooseLeg'),
      undefined,
      [
        ...page.map((leg) => ({ text: `${leg.from} → ${leg.to} · ${leg.carrier} ${leg.flightNumber}`, onPress: () => void applyLeg(leg) })),
        more
          ? { text: t('scan.moreLegs'), onPress: () => chooseLeg(legs, from + perPage) }
          : { text: t('scan.cancel'), style: 'cancel' as const },
      ],
      { cancelable: true },
    );
  };

  const applyPass = (text: string) => {
    try {
      const pass = parseBoardingPass(text);
      if (pass.legs.length === 1) return void applyLeg(pass.legs[0]!);
      chooseLeg(pass.legs, 0);
    } catch (e) {
      setPassNote(e instanceof BcbpError ? t('scan.unreadable') : String(e));
    }
  };

  const runImport = async (source: () => Promise<ImportResult>) => {
    try {
      const r = await source();
      if (r.kind === 'ok') applyPass(r.text);
      else if (r.kind === 'none') setPassNote(Platform.OS === 'ios' ? t('scan.noneIos') : t('scan.none'));
    } catch (e) {
      setPassNote(e instanceof Error ? e.message : String(e));
    }
  };

  // A pass scanned with the camera screen arrives through the hand-off store.
  const onScanned = useEffectEvent((text: string) => applyPass(text));
  useEffect(
    () =>
      useScannedPass.subscribe((s) => {
        if (!s.text) return;
        const text = s.text;
        clearScannedPass();
        onScanned(text);
      }),
    [],
  );

  const parsedNumber = number.trim() ? parseFlightNumber(number) : null;
  const numberError = number.trim() && !parsedNumber ? t('flights.invalidFlightNumber') : null;
  const dateError = isDateString(date) ? null : t('flights.invalidDate');
  const sameAirport = departure && arrival && departure.id === arrival.id ? t('flights.sameAirport') : null;
  const canSave = !!departure && !!arrival && !numberError && !dateError && !sameAirport && !saving;

  // Each lookup gets a number; editing the flight number or a newer lookup makes older answers stale.
  const lookupSeq = useRef(0);

  const fillRoute = async () => {
    const asked = number;
    const id = ++lookupSeq.current;
    setLookup({ busy: true, note: null });
    try {
      const found = await findRoute(asked);
      if (id !== lookupSeq.current) return;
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
      if (id !== lookupSeq.current) return;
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
      void requestReminderPermission().then((ok) => (ok ? syncReminders() : syncNextFlightWidget()));
      void getFlight(id).then(async (flight) => {
        if (!flight) return;
        void autoPrepare(flight);
        try {
          const result = await watchFlightOnInstance(flight, i18n.language.toLowerCase().startsWith('fr') ? 'fr' : 'en');
          if (result === 'permission-denied') Alert.alert(t('flights.instanceWatchPermission'));
        } catch {
          Alert.alert(t('flights.instanceWatchError'));
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.block}>
          <AppText variant="caption" muted>
            {t('scan.fromPass')}
          </AppText>
          <View style={styles.sources}>
            <SourceButton label={t('scan.camera')} onPress={() => router.push('/scan')} />
            <SourceButton label={t('scan.image')} onPress={() => void runImport(importFromImage)} />
            {Platform.OS === 'ios' ? <SourceButton label={t('scan.wallet')} onPress={() => void runImport(importFromWalletPass)} /> : null}
          </View>
          {passNote ? (
            <AppText variant="caption" muted accessibilityLiveRegion="polite">
              {passNote}
            </AppText>
          ) : null}
        </View>
        <Field
          label={t('flights.flightNumber')}
          testID="flight-number-input"
          value={number}
          onChangeText={(v) => {
            setNumber(v);
            lookupSeq.current++;
            setLookup({ busy: false, note: null });
          }}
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
          </View>
        ) : null}
        <AirportPicker testID="flight-departure-airport" label={t('flights.departure')} value={departure} onChange={setDeparture} />
        <AirportPicker testID="flight-arrival-airport" label={t('flights.arrival')} value={arrival} onChange={setArrival} />
        {sameAirport ? <AppText style={{ color: colors.danger }}>{sameAirport}</AppText> : null}
        <Field
          label={t('flights.date')}
          testID="flight-date-input"
          value={date}
          onChangeText={setDate}
          placeholder={t('flights.datePlaceholder')}
          keyboardType="numbers-and-punctuation"
          error={dateError}
        />
        <Field
          label={t('flights.seat')}
          testID="flight-seat-input"
          value={seat}
          onChangeText={setSeat}
          placeholder={t('flights.seatPlaceholder')}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
        <PrimaryButton testID="save-flight" label={t('flights.save')} disabled={!canSave} onPress={() => void save()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SourceButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.source, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.7 : 1 }]}
    >
      <AppText style={{ color: colors.accent }} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  block: { gap: spacing.sm },
  lookup: { gap: spacing.xs, marginTop: -spacing.sm },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  source: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  input: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 17 },
});
