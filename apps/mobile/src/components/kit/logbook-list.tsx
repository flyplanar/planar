/**
 * Inset grouped list pieces for the logbook: section headers, rows with a settings-style icon,
 * value rows and the flight row. Rows round the group's outer corners themselves, so they work
 * both in a SectionList and in a static group.
 */
import { router, type Href } from 'expo-router';
import { Children, isValidElement, cloneElement, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { Glyph } from '@/components/flights/glyph';
import { AppText } from '@/components/ui';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { connectionText } from '@/components/flights/connection-link';
import type { JournalItem } from '@/logbook/journal';
import { routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { LogbookSymbol, logbookIcons, type LogbookIcon } from './logbook-symbol';

const tabular = { fontVariant: ['tabular-nums'] } as const;

/** Where a row sits in its group, for the rounded outer corners and the separators. */
export interface RowPosition {
  first?: boolean;
  last?: boolean;
}

/** Section title. `prominent` for the screen's main parts, plain (small, muted) for groups like months. */
export function LogbookSectionHeader({ title, prominent, trailing }: { title: string; prominent?: boolean; trailing?: ReactNode }) {
  return (
    <View style={[styles.header, prominent ? styles.headerProminent : styles.headerPlain]}>
      <AppText
        variant={prominent ? 'title' : 'caption'}
        muted={!prominent}
        accessibilityRole="header"
        style={[styles.flex, prominent ? styles.prominentText : styles.plainText]}
      >
        {title}
      </AppText>
      {trailing}
    </View>
  );
}

/** Groups static rows and tells each one whether it is first or last. */
export function LogbookGroup({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement) as ReactElement<RowPosition>[];
  return <View>{rows.map((row, index) => cloneElement(row, { first: index === 0, last: index === rows.length - 1 }))}</View>;
}

/** Background, corners and separator of one inset grouped row. `square`: no separator, but not the end of the group. */
function RowFrame({
  first,
  last,
  square,
  pressed,
  inset,
  children,
}: RowPosition & { square?: boolean; pressed?: boolean; inset: number; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.frame,
        { backgroundColor: pressed ? colors.surfaceMuted : colors.surface },
        first && styles.firstRow,
        last && !square && styles.lastRow,
      ]}
    >
      {children}
      {last ? null : <View style={[styles.separator, { left: inset, backgroundColor: colors.border }]} />}
    </View>
  );
}

/** Coloured rounded square holding a white symbol, as in the system settings. */
export function LogbookIconTile({ icon, tint }: { icon: LogbookIcon; tint: string }) {
  return (
    <View style={[styles.iconTile, { backgroundColor: tint }]}>
      <LogbookSymbol icon={icon} size={16} color="#FFFFFF" />
    </View>
  );
}

const ICON_INSET = spacing.lg + 30 + spacing.md;

/** Navigation row: icon, title, optional value, chevron. */
export function LogbookLinkRow({
  href,
  icon,
  tint,
  title,
  value,
  first,
  last,
}: RowPosition & { href: Href; icon: LogbookIcon; tint: string; title: string; value?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={value ? `${title}, ${value}` : title} onPress={() => router.push(href)}>
      {({ pressed }) => (
        <RowFrame first={first} last={last} pressed={pressed} inset={ICON_INSET}>
          <View style={styles.row}>
            <LogbookIconTile icon={icon} tint={tint} />
            <AppText style={styles.flex} numberOfLines={2}>
              {title}
            </AppText>
            {value ? (
              <AppText muted style={tabular} numberOfLines={1}>
                {value}
              </AppText>
            ) : null}
            <LogbookSymbol icon={logbookIcons.chevron} size={13} color={colors.textMuted} />
          </View>
        </RowFrame>
      )}
    </Pressable>
  );
}

/** Action row: icon and an accent-coloured (or red, for destructive actions) label. */
export function LogbookActionRow({
  icon,
  title,
  onPress,
  tone = 'accent',
  accessibilityLabel,
  first,
  last,
}: RowPosition & { icon: LogbookIcon; title: string; onPress: () => void; tone?: 'accent' | 'danger'; accessibilityLabel?: string }) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.danger : colors.accent;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress}>
      {({ pressed }) => (
        <RowFrame first={first} last={last} pressed={pressed} inset={spacing.lg + 22 + spacing.md}>
          <View style={styles.row}>
            <View style={styles.actionIcon}>
              <LogbookSymbol icon={icon} size={18} color={color} />
            </View>
            <AppText style={[styles.flex, { color }]}>{title}</AppText>
          </View>
        </RowFrame>
      )}
    </Pressable>
  );
}

/** Plain text row, for lists of names (countries, time zones). */
export function LogbookTextRow({ title, value, first, last }: RowPosition & { title: string; value?: string }) {
  return (
    <View accessible accessibilityLabel={value ? `${title}, ${value}` : title}>
      <RowFrame first={first} last={last} inset={spacing.lg}>
        <View style={styles.row}>
          <AppText style={styles.flex} selectable>
            {title}
          </AppText>
          {value ? (
            <AppText muted style={tabular} numberOfLines={1}>
              {value}
            </AppText>
          ) : null}
        </View>
      </RowFrame>
    </View>
  );
}

/** Small explanatory text under a group, as in the system settings. */
export function LogbookSectionFooter({ children }: { children: string }) {
  return (
    <AppText variant="caption" muted style={styles.footer}>
      {children}
    </AppText>
  );
}

/** A goal with its progress: icon tile, title and description, a thin progress bar and its status. */
export function LogbookProgressRow({
  icon,
  tint,
  title,
  detail,
  status,
  progress,
  done,
  first,
  last,
}: RowPosition & { icon: LogbookIcon; tint: string; title: string; detail: string; status: string; progress: number; done: boolean }) {
  const { colors } = useTheme();
  const ratio = Math.max(0, Math.min(1, progress));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${title}, ${detail}`}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100), text: status }}
    >
      <RowFrame first={first} last={last} inset={ICON_INSET}>
        <View style={[styles.row, styles.progressRow]}>
          <View style={styles.progressIcon}>
            {done ? (
              <LogbookIconTile icon={icon} tint={tint} />
            ) : (
              <View style={[styles.iconTile, { backgroundColor: colors.surfaceMuted }]}>
                <LogbookSymbol icon={icon} size={16} color={colors.textMuted} />
              </View>
            )}
          </View>
          <View style={[styles.flex, styles.progressBody]}>
            <AppText variant="headline">{title}</AppText>
            <AppText variant="callout" muted>
              {detail}
            </AppText>
            <View style={[styles.progressTrack, { backgroundColor: colors.surfaceMuted }]}>
              <View style={[styles.progressFill, { width: `${ratio * 100}%`, backgroundColor: done ? tint : colors.accent }]} />
            </View>
            <AppText variant="caption" muted style={tabular}>
              {status}
            </AppText>
          </View>
        </View>
      </RowFrame>
    </View>
  );
}

/** Read-only fact: optional icon, title with an optional line below, value on the trailing side. */
export function LogbookValueRow({
  icon,
  tint,
  title,
  value,
  detail,
  first,
  last,
}: RowPosition & { icon?: LogbookIcon; tint?: string; title: string; value: string; detail?: string }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={[title, value, detail].filter(Boolean).join(', ')}>
      <RowFrame first={first} last={last} inset={icon ? ICON_INSET : spacing.lg}>
        <View style={styles.row}>
          {icon ? <LogbookIconTile icon={icon} tint={tint ?? colors.accent} /> : null}
          <View style={styles.flex}>
            <AppText>{title}</AppText>
            {detail ? (
              <AppText variant="caption" muted>
                {detail}
              </AppText>
            ) : null}
          </View>
          <AppText muted style={[tabular, styles.value]} numberOfLines={1}>
            {value}
          </AppText>
        </View>
      </RowFrame>
    </View>
  );
}

function shortDate(date: string, language: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(language, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(y!, m! - 1, d!));
}

/** Opens a journal entry: a flight on its flight sheet, a track on its recording. */
export function openJournalItem(item: Pick<JournalItem, 'kind' | 'id'>): void {
  if (item.kind === 'flight') router.push({ pathname: '/logbook/flight/[id]', params: { id: item.id } });
  else router.push({ pathname: '/logbook/track/[id]', params: { id: item.id } });
}

/**
 * One flight of the journal: route colour dot, codes, date and flight number, distance.
 * Flights open their flight sheet; a recorded track is reachable from the "Track" button.
 * A line joins the dots of two flights in connection, the one flown first being listed below.
 */
export function LogbookFlightRow({ item, first, last, linkedAbove, testID }: RowPosition & {
  item: JournalItem;
  /** The flight listed above leaves from where this one lands. */
  linkedAbove?: boolean;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const known = Boolean(item.from && item.to);
  const dot = !known || item.simulated ? statusColor[scheme].unknown : routeColor(item.from!, item.to!);
  const date = shortDate(item.date, i18n.language);
  const km = formatKm(item.distanceM, i18n.language);
  const title = known ? `${item.from} → ${item.to}` : t('logbook.unknownRoute');
  const carrierCode = item.carrierCode;
  const trackButton = item.kind === 'flight' && item.trackId !== null;
  const open = () => openJournalItem(item);
  const openTrack = () => {
    if (item.trackId) router.push({ pathname: '/logbook/track/[id]', params: { id: item.trackId } });
  };
  // The flight below is in another month: there is no row to join.
  const connection = item.connection && !last ? connectionText(item.connection, item.from ?? '', t) : null;
  const label = [
    known ? t('logbook.routeA11y', { from: item.from, to: item.to }) : t('logbook.unknownRoute'),
    date,
    item.flightNumber,
    km,
    trackButton ? t('logbook.trackRecordedA11y') : null,
    item.simulated ? t('logbook.simulated') : null,
    connection?.label,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={trackButton ? [{ name: 'openTrack', label: t('logbook.openTrack') }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'openTrack') openTrack();
      }}
      onPress={open}
    >
      {({ pressed }) => (
        <RowFrame first={first} last={last || connection !== null} square={!last} pressed={pressed} inset={spacing.lg + 10 + spacing.md}>
          <View style={[styles.row, styles.flightRow]}>
            {linkedAbove ? <View style={[styles.link, styles.linkUp, { backgroundColor: colors.border }]} /> : null}
            {connection ? <View style={[styles.link, styles.linkDown, { backgroundColor: colors.border }]} /> : null}
            <View style={[styles.dot, { backgroundColor: dot }]} />
            <View style={styles.flex}>
              <AppText variant="headline" numberOfLines={1} style={[tabular, item.simulated && { color: colors.textMuted }]}>
                {title}
              </AppText>
              <View style={styles.detailRow}>
                <AppText variant="caption" muted numberOfLines={1} style={styles.shrink}>
                  {date}
                </AppText>
                {item.flightNumber ? (
                  <View style={styles.flightNumber}>
                    <AirlineLogo code={carrierCode} size={18} />
                    <AppText variant="caption" muted numberOfLines={1} style={styles.shrink}>{item.flightNumber}</AppText>
                  </View>
                ) : null}
                {item.simulated ? (
                  <View style={[styles.capsule, { borderColor: colors.border }]}>
                    <AppText variant="caption" muted>
                      {t('logbook.simulated')}
                    </AppText>
                  </View>
                ) : null}
                {trackButton ? (
                  <Pressable
                    accessible={false}
                    onPress={openTrack}
                    hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                    style={({ pressed: trackPressed }) => [
                      styles.capsule,
                      styles.trackCapsule,
                      { backgroundColor: `${colors.accent}1F`, opacity: trackPressed ? 0.6 : 1 },
                    ]}
                  >
                    <LogbookSymbol icon={logbookIcons.track} size={11} color={colors.accent} />
                    <AppText variant="caption" style={{ color: colors.accent }}>
                      {t('logbook.trackBadge')}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            </View>
            <AppText variant="callout" muted style={tabular} numberOfLines={1}>
              {km}
            </AppText>
            <LogbookSymbol icon={logbookIcons.chevron} size={13} color={colors.textMuted} />
          </View>
          {connection ? (
            <View style={styles.connection}>
              <View style={[styles.link, styles.linkAlong, { backgroundColor: colors.border }]} />
              <Glyph ios="arrow.triangle.swap" fallback="⇄" size={12} color={connection.tight ? colors.warning : colors.textMuted} />
              <AppText variant="caption" muted={!connection.tight} numberOfLines={1} style={[styles.shrink, tabular, connection.tight && { color: colors.warning }]}>
                {connection.label}
              </AppText>
            </View>
          ) : null}
        </RowFrame>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.lg },
  headerProminent: { marginTop: spacing.xl, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  headerPlain: { marginTop: spacing.lg, marginBottom: spacing.xs + 2 },
  prominentText: { fontWeight: '700' },
  plainText: { textTransform: 'uppercase', letterSpacing: 0.3 },
  frame: { overflow: 'hidden' },
  firstRow: { borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, borderCurve: 'continuous' },
  lastRow: { borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, borderCurve: 'continuous' },
  separator: { position: 'absolute', right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingLeft: spacing.lg, paddingRight: spacing.lg, paddingVertical: spacing.sm },
  flightRow: { minHeight: 60 },
  iconTile: { width: 30, height: 30, borderRadius: 7, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  actionIcon: { width: 22, alignItems: 'center' },
  value: { maxWidth: '50%', textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  // Under the dot, whose centre is 5 points into the row.
  link: { position: 'absolute', left: spacing.lg + 4, width: 2 },
  linkUp: { top: 0, bottom: '50%' },
  linkDown: { top: '50%', bottom: 0 },
  linkAlong: { top: 0, bottom: 0 },
  connection: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, minHeight: 24, paddingLeft: spacing.lg + 10 + spacing.md, paddingRight: spacing.lg },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  flightNumber: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  trackCapsule: { borderWidth: 0, paddingVertical: 2 },
  footer: { paddingHorizontal: spacing.lg, marginTop: spacing.xs + 2 },
  progressRow: { alignItems: 'flex-start', paddingVertical: spacing.md },
  progressIcon: { paddingTop: 2 },
  progressBody: { gap: 2 },
  progressTrack: { height: 4, borderRadius: radius.pill, overflow: 'hidden', marginTop: spacing.sm, marginBottom: 2 },
  progressFill: { height: '100%', borderRadius: radius.pill },
});
