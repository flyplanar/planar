import { ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/ui';
import { spacing } from '@/theme/tokens';

export default function LogbookScreen() {
  const { t } = useTranslation();
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <EmptyState title={t('logbook.emptyTitle')} body={t('logbook.emptyBody')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { padding: spacing.lg } });
