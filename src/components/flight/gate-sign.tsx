import type { FlightSign } from '@planar/shared';
import type { SFSymbol } from 'expo-symbols';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { Glyph } from './glyph';
import { terminalPlate } from './moment';

const YELLOW = '#FFC53D';
const INK = '#141002';

const ICONS: Record<FlightSign['kind'], { ios: SFSymbol; fallback: string }> = {
  desk: { ios: 'person.crop.rectangle', fallback: '▤' },
  gate: { ios: 'arrow.up.forward', fallback: '↗' },
  terminal: { ios: 'arrow.up.forward', fallback: '↗' },
  arrivalGate: { ios: 'arrow.down.forward', fallback: '↘' },
  arrivalTerminal: { ios: 'arrow.down.forward', fallback: '↘' },
  belt: { ios: 'suitcase.rolling', fallback: '◫' },
};

export function signLabel(kind: FlightSign['kind'], t: TFunction): string {
  if (kind === 'arrivalGate') return t('phase.arrivalGate');
  if (kind === 'arrivalTerminal') return t('phase.arrivalTerminal');
  return t(`flightSheet.tag.${kind}`);
}

/** The one place to go to now, as airports write it: black on yellow. */
export function GateSign({ sign }: { sign: FlightSign }) {
  const { t } = useTranslation();
  const label = signLabel(sign.kind, t);
  const isTerminal = sign.kind === 'terminal' || sign.kind === 'arrivalTerminal';
  const plate = isTerminal ? sign.value : sign.terminal;
  const { ios, fallback } = ICONS[sign.kind];
  return (
    <View
      style={styles.band}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={[`${label} ${sign.value}`, sign.was ? t('phase.wasGate', { gate: sign.was }) : null, sign.terminal ? `${t('flightSheet.tag.terminal')} ${sign.terminal}` : null].filter(Boolean).join(', ')}
    >
      <Glyph ios={ios} fallback={fallback} size={24} color={INK} weight="bold" />
      <AppText style={[styles.label, styles.ink]} numberOfLines={2}>
        {label}
      </AppText>
      {plate ? (
        <View style={styles.plate}>
          <AppText style={styles.plateText} numberOfLines={1}>
            {terminalPlate(plate)}
          </AppText>
        </View>
      ) : null}
      {isTerminal ? null : (
        <View style={styles.value}>
          {sign.was ? (
            <AppText style={[styles.was, styles.ink]} numberOfLines={1}>
              {sign.was}
            </AppText>
          ) : null}
          <AppText style={[styles.info, styles.ink]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
            {sign.value}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: YELLOW },
  ink: { color: INK },
  label: { flexShrink: 1, fontSize: 18, lineHeight: 22, fontWeight: '700' },
  plate: { backgroundColor: INK, borderRadius: 6, borderCurve: 'continuous', paddingHorizontal: 8, paddingVertical: 3 },
  plateText: { color: YELLOW, fontSize: 18, lineHeight: 22, fontWeight: '800' },
  value: { flex: 1, minWidth: 0, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'baseline', gap: spacing.sm },
  was: { fontSize: 18, lineHeight: 22, fontWeight: '600', opacity: 0.65, textDecorationLine: 'line-through' },
  info: { flexShrink: 1, fontSize: 34, lineHeight: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
