import { BcbpError, isDateString, localDateString, parseBoardingPass, parseFlightNumber, type BoardingPassLeg } from '@planar/shared';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AirportPicker } from '@/components/airport-picker';
import { Glyph } from '@/components/flights/glyph';
import { RouteFlightsStep } from '@/components/flights/route-flights-step';
import { FORM_LEADING, FormRow, FormSection } from '@/components/kit/add-flight-form';
import { SheetHeaderActions } from '@/components/kit/add-flight-sheet';
import { AppText } from '@/components/ui';
import { importFromImage, importFromWalletPass, type ImportResult } from '@/boarding/import';
import { clearScannedPass, useScannedPass } from '@/boarding/store';
import { getAirportByIata, type AirportRow } from '@/db/airports';
import { createFlight, getFlight } from '@/db/flights';
import { syncNextFlightWidget } from '@/widgets/sync';
import { autoPrepare } from '@/packs/run';
import { requestReminderPermission, syncReminders } from '@/notifications/reminders';
import { InstanceRequestError, watchFlightOnInstance } from '@/providers/instance';
import { findRoute } from '@/providers/route-lookup';
import { routeSearchers } from '@/providers/route-search';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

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

  // A pass scanned with the camera screen, or shared by another app, arrives through the hand-off store.
  const onScanned = useEffectEvent((text: string) => applyPass(text));
  useEffect(() => {
    const take = ({ text }: { text: string | null }) => {
      if (!text) return;
      clearScannedPass();
      onScanned(text);
    };
    // A shared pass is there before this screen.
    take(useScannedPass.getState());
    return useScannedPass.subscribe(take);
  }, []);

  const parsedNumber = number.trim() ? parseFlightNumber(number) : null;
  const numberError = number.trim() && !parsedNumber ? t('flights.invalidFlightNumber') : null;
  const dateError = isDateString(date) ? null : t('flights.invalidDate');
  const sameAirport = departure && arrival && departure.id === arrival.id ? t('flights.sameAirport') : null;
  const canSave = !!departure && !!arrival && !numberError && !dateError && !sameAirport && !saving;

  // Without a number, a second step looks for the flight, when a provider with a key can.
  const [canSearch, setCanSearch] = useState(false);
  const [step, setStep] = useState<'form' | 'flights'>('form');
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (!isDateString(date)) return;
    let active = true;
    void routeSearchers(date)
      .then((providers) => active && setCanSearch(providers.length > 0))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [date]);
  const searchNext = canSearch && !number.trim();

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
    } catch {
      if (id !== lookupSeq.current) return;
      setLookup({ busy: false, note: t('flights.routeError') });
    }
  };

  /** `chosen`: number found in the second step, if any. */
  const save = async (chosen: string | null = null) => {
    const flightNumber = chosen ? parseFlightNumber(chosen) : parsedNumber;
    if (!departure || !arrival || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      const id = Crypto.randomUUID();
      await createFlight({
        id,
        carrier: flightNumber?.carrier ?? null,
        number: flightNumber?.number ?? null,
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
        } catch (error) {
          if (error instanceof InstanceRequestError && error.status === 401) {
            Alert.alert(t('instance.error.auth'), undefined, [
              { text: t('settings.cancel'), style: 'cancel' },
              { text: t('instance.reconnect'), onPress: () => router.push('/settings/instance') },
            ]);
            return;
          }
          Alert.alert(t('flights.instanceWatchError'));
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
      setStep('form');
    }
  };

  if (step === 'flights' && departure && arrival) {
    return (
      <>
        <SheetHeaderActions
          cancelLabel={t('flights.search.back')}
          onCancel={() => setStep('form')}
          confirm={{ label: t('flights.addConfirm'), onPress: () => void save(found), disabled: !found || saving, testID: 'save-flight' }}
        />
        <RouteFlightsStep departure={departure} arrival={arrival} date={date} selected={found} onSelect={setFound} onSkip={() => void save()} />
      </>
    );
  }

  return (
    <>
      <SheetHeaderActions
        cancelLabel={t('flights.cancel')}
        confirm={
          searchNext
            ? {
                label: t('flights.search.next'),
                onPress: () => {
                  setFound(null);
                  setStep('flights');
                },
                disabled: !canSave,
                testID: 'search-flight',
              }
            : { label: t('flights.addConfirm'), onPress: () => void save(), disabled: !canSave, testID: 'save-flight' }
        }
      />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <FormSection title={t('scan.fromPass')} footer={passNote}>
          <View style={styles.sources}>
            <SourceButton icon="camera.viewfinder" fallback="▦" label={t('scan.camera')} onPress={() => router.push('/scan')} />
            <SourceDivider />
            <SourceButton icon="photo.on.rectangle" fallback="▧" label={t('scan.image')} onPress={() => void runImport(importFromImage)} />
            {Platform.OS === 'ios' ? (
              <>
                <SourceDivider />
                <SourceButton icon="wallet.pass" fallback="▤" label={t('scan.wallet')} onPress={() => void runImport(importFromWalletPass)} />
              </>
            ) : null}
          </View>
        </FormSection>

        <FormSection
          title={t('flights.flightNumber')}
          footer={numberError ?? lookup.note ?? (searchNext ? t('flights.search.hint') : null)}
          footerTone={numberError ? 'danger' : 'muted'}
        >
          <FormRow>
            <TextInput
              testID="flight-number-input"
              value={number}
              onChangeText={(v) => {
                setNumber(v);
                lookupSeq.current++;
                setLookup({ busy: false, note: null });
              }}
              placeholder={t('flights.flightNumberPlaceholder')}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={t('flights.flightNumber')}
              autoCapitalize="characters"
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="done"
              style={[styles.input, { color: colors.text }]}
            />
          </FormRow>
          {parsedNumber ? (
            <FormRow onPress={() => void fillRoute()} disabled={lookup.busy} accessibilityState={{ disabled: lookup.busy, busy: lookup.busy }}>
              <View style={styles.leading}>
                {lookup.busy ? <ActivityIndicator size="small" color={colors.accent} /> : <Glyph ios="magnifyingglass" fallback="⌕" size={18} color={colors.accent} />}
              </View>
              <AppText style={[styles.flex, { color: colors.accent }]}>
                {lookup.busy ? t('flights.routeSearching') : t('flights.findRoute')}
              </AppText>
            </FormRow>
          ) : null}
        </FormSection>

        <FormSection
          title={t('flights.route')}
          footer={sameAirport ?? (departure && arrival ? null : t('flights.airportHint'))}
          footerTone={sameAirport ? 'danger' : 'muted'}
        >
          <AirportPicker
            testID="flight-departure-airport"
            icon="airplane.departure"
            label={t('flights.departure')}
            value={departure}
            onChange={setDeparture}
          />
          <AirportPicker testID="flight-arrival-airport" icon="airplane.arrival" label={t('flights.arrival')} value={arrival} onChange={setArrival} />
        </FormSection>

        <FormSection footer={dateError ?? error} footerTone="danger">
          <DateRow testID="flight-date-input" label={t('flights.date')} value={date} onChange={setDate} />
          <FormRow>
            <AppText style={styles.rowLabel} numberOfLines={1}>
              {t('flights.seat')}
            </AppText>
            <TextInput
              testID="flight-seat-input"
              value={seat}
              onChangeText={setSeat}
              placeholder={t('flights.seatPlaceholder')}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={t('flights.seat')}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              maxLength={5}
              style={[styles.input, styles.trailingInput, { color: colors.text }]}
            />
          </FormRow>
        </FormSection>
      </ScrollView>
    </>
  );
}

function SourceDivider() {
  const { colors } = useTheme();
  return <View style={[styles.sourceDivider, { backgroundColor: colors.border }]} />;
}

function SourceButton({ icon, fallback, label, onPress }: { icon: SFSymbol; fallback: string; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.source, pressed && { backgroundColor: colors.surfaceMuted }]}
    >
      <Glyph ios={icon} fallback={fallback} size={22} color={colors.accent} />
      <AppText variant="caption" style={{ color: colors.accent }} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Departure date row: the system compact picker on iOS, a dialog on Android. */
function DateRow({ label, value, onChange, testID }: { label: string; value: string; onChange: (date: string) => void; testID?: string }) {
  const { colors, scheme } = useTheme();
  const { i18n, t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const parsedDate = new Date(`${value}T12:00:00`);
  const selectedDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const formattedDate = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(selectedDate);
  const pickerProps = {
    value: selectedDate,
    mode: 'date' as const,
    accentColor: colors.accent,
    themeVariant: scheme,
    onValueChange: (_event: unknown, date: Date) => onChange(localDateString(date)),
  };

  if (Platform.OS === 'ios') {
    return (
      <FormRow>
        <AppText style={styles.rowLabel} numberOfLines={1}>
          {label}
        </AppText>
        <DateTimePicker {...pickerProps} testID={testID} display="compact" locale={i18n.language.startsWith('fr') ? 'fr_FR' : 'en_GB'} />
      </FormRow>
    );
  }

  return (
    <>
      <FormRow testID={testID} accessibilityLabel={`${label}, ${formattedDate}`} onPress={() => setDialogOpen(true)}>
        <AppText style={styles.rowLabel} numberOfLines={1}>
          {label}
        </AppText>
        <AppText style={[styles.dateValue, { color: colors.accent }]}>{formattedDate}</AppText>
      </FormRow>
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
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  sources: { flexDirection: 'row', alignItems: 'stretch' },
  source: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: spacing.xs + 2, paddingHorizontal: spacing.xs, paddingVertical: spacing.md },
  sourceDivider: { width: StyleSheet.hairlineWidth, marginVertical: spacing.md },
  leading: { width: FORM_LEADING, alignItems: 'center' },
  rowLabel: { flex: 1 },
  input: { flex: 1, minHeight: 44, fontSize: 17, paddingVertical: 0 },
  trailingInput: { flex: 0, minWidth: 72, textAlign: 'right' },
  dateValue: { fontVariant: ['tabular-nums'] },
});
