import { Button, ContentUnavailableView, Host } from '@expo/ui/swift-ui';
import { buttonStyle, controlSize } from '@expo/ui/swift-ui/modifiers';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { useTheme } from '@/theme/use-theme';

/** First-run state: the system "content unavailable" view with one clear action. */
export function EmptyFlights({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Host matchContents={{ vertical: true }} seedColor={colors.accent} style={styles.host}>
      <ContentUnavailableView
        title={t('flights.emptyTitle')}
        systemImage="airplane.departure"
        description={t('flights.emptyBody')}
        actions={
          <Button
            testID="flight-add"
            label={t('flights.add')}
            systemImage="plus"
            onPress={onAdd}
            modifiers={[buttonStyle('borderedProminent'), controlSize('large')]}
          />
        }
      />
    </Host>
  );
}

const styles = StyleSheet.create({
  host: { width: '100%' },
});
