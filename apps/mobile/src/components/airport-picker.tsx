import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { searchAirports, type AirportRow } from '@/db/airports';
import { airportCode } from '@/db/flights';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './ui';

/** Airport data stores ISO 3166-1 alpha-2 country codes (for example FR or US). */
function countryFlag(country: string): string {
  const code = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🏳️';
  return String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

export function useAirportSearch(query: string): { results: AirportRow[]; error: string | null } {
  const [results, setResults] = useState<AirportRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(() => {
      if (!query.trim()) {
        setResults([]);
        return;
      }
      searchAirports(query, 8)
        .then((rows) => {
          if (!cancelled) {
            setResults(rows);
            setError(null);
          }
        })
        .catch((e: unknown) => !cancelled && setError(String(e)));
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query]);
  return { results, error };
}

/** Pick one airport from the offline database: a search field, then the chosen airport. */
export function AirportPicker({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: AirportRow | null;
  onChange: (a: AirportRow | null) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const { results, error } = useAirportSearch(value ? '' : query);

  if (value) {
    const flag = countryFlag(value.country);
    return (
      <View style={styles.block}>
        <AppText variant="caption" muted>
          {label}
        </AppText>
        <View style={[styles.chosen, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
          <AppText accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
            {flag}
          </AppText>
          <AppText variant="readout">{airportCode(value)}</AppText>
          <AppText style={styles.flex} numberOfLines={2}>
            {value.name}
            {value.city ? ` · ${value.city}` : ''}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('flights.change')} ${label}`}
            onPress={() => {
              onChange(null);
              setQuery('');
            }}
            hitSlop={8}
          >
            <AppText style={{ color: colors.accent }}>{t('flights.change')}</AppText>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.block}>
      <AppText variant="caption" muted>
        {label}
      </AppText>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('flights.searchPlaceholder')}
        placeholderTextColor={colors.textMuted}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        accessibilityLabel={label}
        testID={testID}
        style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
      />
      {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
      {query.trim() && !results.length && !error ? <AppText muted>{t('flights.noResult')}</AppText> : null}
      {results.map((a) => (
        <Pressable
          key={a.id}
          accessibilityRole="button"
          accessibilityLabel={`${airportCode(a)}, ${a.name}${a.city ? `, ${a.city}` : ''}, ${a.country}`}
          testID={`airport-result-${airportCode(a)}`}
          onPress={() => onChange(a)}
          style={({ pressed }) => [styles.result, { borderColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
        >
          <AppText accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
            {countryFlag(a.country)}
          </AppText>
          <AppText variant="readout" style={styles.code}>
            {airportCode(a)}
          </AppText>
          <View style={styles.flex}>
            <AppText numberOfLines={1}>{a.name}</AppText>
            <AppText variant="caption" muted numberOfLines={1}>
              {[a.city, a.country, a.icao].filter(Boolean).join(' · ')}
            </AppText>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  input: { minHeight: 54, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 17 },
  chosen: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  flag: { fontSize: 21, lineHeight: 26, minWidth: 28, textAlign: 'center' },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  code: { minWidth: 56 },
  flex: { flex: 1 },
});
