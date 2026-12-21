import { BcbpError, isDateString, localDateString, parseBoardingPass, parseFlightNumber, type BoardingPassLeg } from '@planar/shared';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import * as Crypto from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AirportPicker } from '@/components/airport-picker';
import { Glyph } from '@/components/flights/glyph';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { importFromImage, importFromWalletPass, type ImportResult } from '@/boarding/import';
import { clearScannedPass, useScannedPass } from '@/boarding/store';
import { getAirportByIata, type AirportRow } from '@/db/airports';
import { createFlight, getFlight } from '@/db/flights';
import { syncNextFlightWidget } from '@/widgets/sync';
import { autoPrepare } from '@/packs/run';
import { requestReminderPermission, syncReminders } from '@/notifications/reminders';
import { watchFlightOnInstance } from '@/providers/instance';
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
        style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: error ? colors.danger : colors.border }]}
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

/** Leave the add sheet. Opened from a deep link (planar://add) there is no presenter to dismiss to. */
function closeSheet() {
  if (router.canDismiss()) router.dismiss();
  else if (router.canGoBack()) router.back();
  else router.replace('/');
}

/**
 * Show the saved flight in place of the form. Presented over the list, the sheet is dismissed first;
 * opened from a deep link it is the only screen, so the list replaces it and the flight goes on top.
 */
function openSavedFlight(id: string) {
  if (router.canDismiss()) router.dismiss();
  else router.replace('/');
  router.push({ pathname: '/flight/[id]', params: { id } });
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
      openSavedFlight(id);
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
    <>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={t('flights.cancel')} onPress={closeSheet} hitSlop={8}>
              <AppText style={{ color: colors.accent }}>{t('flights.cancel')}</AppText>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Card style={styles.sourceCard}>
            <AppText variant="headline" style={styles.sectionTitle} accessibilityRole="header">
              {t('scan.fromPass')}
            </AppText>
            <View style={styles.sources}>
              <SourceButton ios="camera.viewfinder" fallback="▦" label={t('scan.camera')} onPress={() => router.push('/scan')} />
              <SourceButton ios="photo" fallback="▧" label={t('scan.image')} onPress={() => void runImport(importFromImage)} />
              {Platform.OS === 'ios' ? (
                <SourceButton ios="wallet.pass.fill" fallback="▤" label={t('scan.wallet')} onPress={() => void runImport(importFromWalletPass)} />
              ) : null}
            </View>
            {passNote ? (
              <AppText variant="callout" muted accessibilityLiveRegion="polite">
                {passNote}
              </AppText>
            ) : null}
          </Card>
          <Card style={styles.formCard}>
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
            <DateField testID="flight-date-input" label={t('flights.date')} value={date} onChange={setDate} error={dateError} />
            <Field
              label={t('flights.seat')}
              testID="flight-seat-input"
              value={seat}
              onChangeText={setSeat}
              placeholder={t('flights.seatPlaceholder')}
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </Card>
          {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
          <PrimaryButton testID="save-flight" label={t('flights.save')} disabled={!canSave} onPress={() => void save()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

function SourceButton({ ios, fallback, label, onPress }: { ios: Parameters<typeof Glyph>[0]['ios']; fallback: string; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.source, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.74 : 1 }]}
    >
      <View style={[styles.sourceIcon, { backgroundColor: colors.surfaceMuted }]}>
        <Glyph ios={ios} fallback={fallback} size={20} color={colors.accent} />
      </View>
      <AppText variant="caption" style={[styles.sourceLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

function DateField({ label, value, onChange, error, testID }: { label: string; value: string; onChange: (date: string) => void; error: string | null; testID?: string }) {
  const { colors, scheme } = useTheme();
  const { i18n, t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const parsedDate = new Date(`${value}T12:00:00`);
  const selectedDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const formattedDate = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }).format(selectedDate);
  const pickerProps = {
    value: selectedDate,
    mode: 'date' as const,
    accentColor: colors.accent,
    themeVariant: scheme,
    onValueChange: (_event: unknown, date: Date) => onChange(localDateString(date)),
  };

  return (
    <View style={styles.block}>
      <AppText variant="caption" muted>
        {label}
      </AppText>
      {Platform.OS === 'ios' ? (
        <View style={[styles.datePickerContainer, { backgroundColor: colors.surfaceMuted }]}>
          <DateTimePicker
            {...pickerProps}
            testID={testID}
            display="compact"
            locale={i18n.language.startsWith('fr') ? 'fr_FR' : 'en_GB'}
            style={styles.nativeDatePicker}
          />
        </View>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}, ${formattedDate}`}
            testID={testID}
            onPress={() => setDialogOpen(true)}
            style={({ pressed }) => [styles.dateButton, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.72 : 1 }]}
          >
            <AppText style={styles.dateText}>{formattedDate}</AppText>
            <Glyph ios="calendar" fallback="▦" size={19} color={colors.accent} />
          </Pressable>
          {dialogOpen ? (
            <DateTimePicker
              {...pickerProps}
              presentation="dialog"
              negativeButton={{ label: t('flights.cancel') }}
              onValueChange={(_event, date) => {
                onChange(localDateString(date));
                setDialogOpen(false);
              }}
              onDismiss={() => setDialogOpen(false)}
            />
          ) : null}
        </>
      )}
      {error ? (
        <AppText variant="caption" style={{ color: colors.danger }} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  sourceCard: { gap: spacing.md },
  sectionTitle: { fontWeight: '700' },
  formCard: { gap: spacing.lg },
  block: { gap: spacing.sm },
  lookup: { gap: spacing.xs, marginTop: -spacing.sm },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  source: {
    flexBasis: '31%',
    flexGrow: 1,
    minWidth: 88,
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  sourceIcon: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  sourceLabel: { fontWeight: '700' },
  datePickerContainer: { minHeight: 54, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md },
  nativeDatePicker: { width: '100%', height: 40 },
  dateButton: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, borderRadius: radius.md },
  dateText: { fontVariant: ['tabular-nums'] },
  input: { minHeight: 54, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 17 },
});
