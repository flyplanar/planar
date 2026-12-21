import type { SFSymbol } from 'expo-symbols';
import { Fragment, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { searchAirports, type AirportRow } from '@/db/airports';
import { airportCode } from '@/db/flights';
import { Glyph } from '@/components/flights/glyph';
import { FORM_LEADING, FORM_LEADING_INSET, FormRow, FormSeparator, countryFlag, countryName } from '@/components/kit/add-flight-form';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './ui';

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

/** "City, Country" for a second line, falling back to whichever part is known. */
function place(a: AirportRow, language: string): string {
  return [a.city, countryName(a.country, language)].filter(Boolean).join(', ');
}

function Flag({ country }: { country: string }) {
  return (
    <AppText accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.flag}>
      {countryFlag(country) || '🏳️'}
    </AppText>
  );
}

/**
 * Pick one airport from the offline database, laid out as rows of a grouped form section:
 * a search field with live results, then the chosen airport with its country flag.
 */
export function AirportPicker({
  label,
  value,
  onChange,
  icon,
  testID,
}: {
  label: string;
  value: AirportRow | null;
  onChange: (a: AirportRow | null) => void;
  /** SF Symbol shown before the search field (for example airplane.departure). */
  icon: SFSymbol;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const { results, error } = useAirportSearch(value ? '' : query);

  if (value) {
    const code = airportCode(value);
    const where = place(value, i18n.language);
    return (
      <FormRow>
        <Flag country={value.country} />
        <View style={styles.flex} accessible accessibilityLabel={`${label}, ${code}, ${value.name}${where ? `, ${where}` : ''}`}>
          <View style={styles.titleLine}>
            <AppText variant="headline" style={styles.code}>
              {code}
            </AppText>
            <AppText style={styles.flex} numberOfLines={1}>
              {value.name}
            </AppText>
          </View>
          <AppText variant="callout" muted numberOfLines={1}>
            {where ? `${label} · ${where}` : label}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('flights.change')} ${label}`}
          onPress={() => {
            onChange(null);
            setQuery('');
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.change, { opacity: pressed ? 0.5 : 1 }]}
        >
          <AppText style={{ color: colors.accent }}>{t('flights.change')}</AppText>
        </Pressable>
      </FormRow>
    );
  }

  const searching = !!query.trim();
  return (
    <View>
      <FormRow>
        <View style={styles.leading}>
          <Glyph ios={icon} fallback="✈" size={20} color={colors.accent} />
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={label}
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          accessibilityLabel={label}
          accessibilityHint={t('flights.searchPlaceholder')}
          testID={testID}
          style={[styles.input, { color: colors.text }]}
        />
      </FormRow>
      {error ? (
        <>
          <FormSeparator inset={FORM_LEADING_INSET} />
          <FormRow>
            <AppText variant="callout" style={[styles.indent, { color: colors.danger }]}>
              {error}
            </AppText>
          </FormRow>
        </>
      ) : null}
      {searching && !results.length && !error ? (
        <>
          <FormSeparator inset={FORM_LEADING_INSET} />
          <FormRow>
            <AppText variant="callout" muted style={styles.indent} accessibilityLiveRegion="polite">
              {t('flights.noResult')}
            </AppText>
          </FormRow>
        </>
      ) : null}
      {results.map((a) => {
        const code = airportCode(a);
        const where = place(a, i18n.language);
        return (
          <Fragment key={a.id}>
            <FormSeparator inset={FORM_LEADING_INSET} />
            <FormRow
              accessibilityLabel={`${code}, ${a.name}${where ? `, ${where}` : ''}`}
              testID={`airport-result-${code}`}
              onPress={() => onChange(a)}
            >
              <Flag country={a.country} />
              <View style={styles.flex}>
                <View style={styles.titleLine}>
                  <AppText variant="headline" style={styles.code}>
                    {code}
                  </AppText>
                  <AppText style={styles.flex} numberOfLines={1}>
                    {a.name}
                  </AppText>
                </View>
                <AppText variant="callout" muted numberOfLines={1}>
                  {[where, a.icao && a.icao !== code ? a.icao : null].filter(Boolean).join(' · ')}
                </AppText>
              </View>
            </FormRow>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  leading: { width: FORM_LEADING, alignItems: 'center' },
  flag: { fontSize: 22, lineHeight: 28, width: FORM_LEADING, textAlign: 'center' },
  titleLine: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  code: { fontVariant: ['tabular-nums'] },
  change: { minHeight: 44, justifyContent: 'center' },
  indent: { marginLeft: FORM_LEADING + spacing.md },
  input: { flex: 1, minHeight: 44, fontSize: 17, paddingVertical: 0 },
});
