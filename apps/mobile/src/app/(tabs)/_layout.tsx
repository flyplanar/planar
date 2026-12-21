import { NativeTabs } from 'expo-router/native-tabs';
import { useTranslation } from 'react-i18next';

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="(flights)" testID="tab-flights" accessibilityLabel={t('tabs.flights')}>
        <NativeTabs.Trigger.Label>{t('tabs.flights')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="airplane.departure" md="flight_takeoff" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inflight" testID="tab-inflight" accessibilityLabel={t('tabs.inflight')}>
        <NativeTabs.Trigger.Label>{t('tabs.inflight')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="logbook" testID="tab-logbook" accessibilityLabel={t('tabs.logbook')}>
        <NativeTabs.Trigger.Label>{t('tabs.logbook')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'book.closed', selected: 'book.closed.fill' }} md="menu_book" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings" testID="tab-settings" accessibilityLabel={t('tabs.settings')}>
        <NativeTabs.Trigger.Label>{t('tabs.settings')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
