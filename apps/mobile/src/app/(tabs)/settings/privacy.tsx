import { Stack } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flights/glyph';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { brand, gradient } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SECTIONS = [
  { title: 'privacy.localTitle', body: 'privacy.localBody', icon: 'location.fill', fallback: '⌖', accent: brand.meadow[1] },
  { title: 'privacy.networkTitle', body: 'privacy.networkBody', icon: 'network', fallback: '◎', accent: brand.lagoon[1] },
  { title: 'privacy.deviceTitle', body: 'privacy.deviceBody', icon: 'iphone', fallback: '▯', accent: brand.sunset[1] },
  { title: 'privacy.retentionTitle', body: 'privacy.retentionBody', icon: 'archivebox.fill', fallback: '▤', accent: brand.dusk[1] },
] as const;

export default function PrivacyScreen() {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState<string | null>(SECTIONS[0].title);

  return (
    <>
      <Stack.Screen options={{ title: t('settings.privacyTitle') }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        <View style={[styles.hero, { backgroundImage: gradient('night', 145) }]}>
          <View style={styles.heroTop}>
            <View style={styles.heroIcon}>
              <Glyph ios="lock.shield.fill" fallback="◈" size={22} color="#FFFFFF" />
            </View>
            <View style={styles.heroLabel}>
              <AppText variant="caption" style={styles.eyebrow}>
                PLANAR
              </AppText>
            </View>
          </View>
          <AppText variant="callout" style={styles.heroBody}>
            {t('privacy.intro')}
          </AppText>
        </View>

        <View style={styles.sections}>
          {SECTIONS.map((section) => {
            const isExpanded = expanded === section.title;
            return (
              <View key={section.title} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(section.title)}
                  accessibilityState={{ expanded: isExpanded }}
                  onPress={() => setExpanded(isExpanded ? null : section.title)}
                  style={({ pressed }) => [styles.sectionHeader, pressed && styles.pressed]}
                >
                  <View style={[styles.sectionIcon, { backgroundColor: `${section.accent}22` }]}>
                    <Glyph ios={section.icon} fallback={section.fallback} size={19} color={section.accent} />
                  </View>
                  <AppText variant="headline" style={styles.sectionTitle}>
                    {t(section.title)}
                  </AppText>
                  <View style={styles.chevron} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <AppText variant="title" muted style={isExpanded ? styles.chevronUp : undefined}>
                      ⌄
                    </AppText>
                  </View>
                </Pressable>
                {isExpanded ? (
                  <View style={[styles.sectionBody, { borderTopColor: colors.border }]}>
                    <AppText muted>{t(section.body)}</AppText>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  hero: { borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.xl, gap: spacing.lg, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  heroLabel: { flex: 1, gap: 2 },
  eyebrow: { color: 'rgba(255,255,255,0.72)', fontWeight: '700', letterSpacing: 1.3 },
  heroBody: { color: 'rgba(255,255,255,0.9)' },
  sections: { gap: spacing.sm },
  card: { borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sectionHeader: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  sectionIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { flex: 1 },
  chevron: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  chevronUp: { transform: [{ rotate: '180deg' }] },
  sectionBody: { borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg },
  pressed: { opacity: 0.72 },
});
