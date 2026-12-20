import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Card, EmptyState } from '@/components/ui';
import { searchAirports, type AirportRow } from '@/db/airports';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

function useAirportSearch(query: string): { results: AirportRow[]; error: string | null } {
  const [results, setResults] = useState<AirportRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(() => {
      if (!query.trim()) {
        setResults([]);
        return;
      }
      searchAirports(query)
        .then((rows) => !cancelled && (setResults(rows), setError(null)))
        .catch((e: unknown) => !cancelled && setError(String(e)));
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query]);
  return { results, error };
}

export default function FlightsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const { results, error } = useAirportSearch(query);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
    >
      <EmptyState title={t('flights.emptyTitle')} body={t('flights.emptyBody')}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('flights.searchPlaceholder')}
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          accessibilityLabel={t('flights.searchPlaceholder')}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
      </EmptyState>
      {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
      {query.trim() && !results.length && !error ? <AppText muted>{t('flights.noResult')}</AppText> : null}
      {results.map((a) => (
        <Card key={a.id} style={styles.row} accessible accessibilityLabel={`${a.iata ?? a.ident}, ${a.name}`}>
          <AppText variant="readout" style={styles.code}>
            {a.iata ?? a.icao ?? a.ident}
          </AppText>
          <View style={styles.rowText}>
            <AppText variant="headline" numberOfLines={1}>
              {a.name}
            </AppText>
            <AppText variant="callout" muted numberOfLines={1}>
              {[a.city, a.country, a.icao].filter(Boolean).join(' · ')} · {t('flights.runways', { count: a.runway_count })}
            </AppText>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  input: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md, fontSize: 17, marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  code: { minWidth: 64 },
  rowText: { flex: 1, gap: 2 },
});
