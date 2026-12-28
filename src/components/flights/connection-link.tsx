import { formatDuration, SHORT_CONNECTION_MIN, type Connection } from '@planar/shared';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flights/glyph';
import { AppText } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Card edge inset, so the link sits under the cards' flight icon. */
const LINE_INSET = spacing.lg + 8;

/** What a connection says, and whether it is a tight one. */
export function connectionText(connection: Connection, code: string, t: TFunction): { label: string; tight: boolean } {
  const tight = connection.minutes !== null && connection.minutes < SHORT_CONNECTION_MIN;
  if (connection.minutes !== null && connection.minutes <= 0) return { label: t('flights.connectionMissed', { airport: code }), tight };
  const duration = connection.minutes !== null ? formatDuration(connection.minutes) : null;
  const label = duration
    ? t(tight ? 'flights.connectionShort' : 'flights.connectionFor', { airport: code, duration })
    : t('flights.connectionAt', { airport: code });
  return { label, tight };
}

/**
 * Joins two flight cards of the same journey: a short line between them with where the traveller
 * changes planes and for how long. Tight connections are shown in the warning colour.
 */
export function ConnectionLink({ connection, code }: { connection: Connection; code: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { label, tight } = connectionText(connection, code, t);
  const tint = tight ? colors.warning : colors.textMuted;

  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      <View style={styles.rail}>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
        <Glyph ios="arrow.triangle.swap" fallback="⇄" size={14} color={tint} />
        <View style={[styles.line, { backgroundColor: colors.border }]} />
      </View>
      <AppText variant="caption" numberOfLines={1} style={[styles.text, { color: tint }]}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: LINE_INSET - 7, marginVertical: -spacing.xs },
  rail: { alignItems: 'center', gap: 3, height: 44, justifyContent: 'center' },
  line: { width: 2, flex: 1, borderRadius: 1 },
  text: { flex: 1, fontVariant: ['tabular-nums'] },
});
