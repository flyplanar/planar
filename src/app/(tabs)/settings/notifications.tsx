import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, Platform } from 'react-native';
import { SettingsButtonRow, SettingsList, SettingsMessageRow, SettingsSection, SettingsToggleRow } from '@/components/kit/settings-list';
import { syncFriendAlerts } from '@/notifications/friend-alerts';
import { requestReminderPermission, syncReminders } from '@/notifications/reminders';
import { syncFlightWatches } from '@/notifications/watches';
import { getPlanarInstanceCredentials } from '@/providers/instance';
import { useSettings } from '@/settings/store';
import { syncFriendActivity } from '@/widgets/friend-activity';

/** What Planar may tell the user about, and whether the system lets it. */
export default function NotificationsScreen() {
  const { t } = useTranslation();
  const { notifyReminders, setNotifyReminders, notifyChanges, setNotifyChanges, notifyFriends, setNotifyFriends, friendActivity, setFriendActivity, notifyEncounters, setNotifyEncounters } = useSettings();
  const [permission, setPermission] = useState<{ granted: boolean; canAskAgain: boolean } | null>(null);
  const [hasInstance, setHasInstance] = useState(false);
  const [unreachable, setUnreachable] = useState(false);

  const read = useCallback(() => {
    void Notifications.getPermissionsAsync().then(setPermission);
    void getPlanarInstanceCredentials()
      .catch(() => null)
      .then((credentials) => setHasInstance(credentials !== null));
  }, []);
  useFocusEffect(read);
  // Back from the system settings.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => subscription.remove();
  }, [read]);

  const applyChanges = () => void syncFlightWatches().then((complete) => setUnreachable(!complete), () => setUnreachable(true));
  const allow = async () => {
    if (!permission?.canAskAgain) return void Linking.openSettings();
    if (await requestReminderPermission()) {
      void syncReminders();
      void syncFriendAlerts();
      applyChanges();
    }
    read();
  };

  return (
    <SettingsList>
      {permission && !permission.granted ? (
        <SettingsSection footer={t('notifications.deniedBody')}>
          <SettingsMessageRow tone="warning" text={t('notifications.denied')} />
          <SettingsButtonRow label={t(permission.canAskAgain ? 'notifications.allow' : 'notifications.openSettings')} onPress={() => void allow()} />
        </SettingsSection>
      ) : null}
      <SettingsSection title={t('notifications.myFlights')} footer={t('notifications.remindersFooter')}>
        <SettingsToggleRow
          label={t('notifications.reminders')}
          value={notifyReminders}
          onChange={(on) => {
            setNotifyReminders(on);
            void syncReminders();
          }}
        />
      </SettingsSection>
      <SettingsSection footer={t(hasInstance ? 'notifications.changesInstance' : 'notifications.changesPhone')}>
        <SettingsToggleRow
          label={t('notifications.changes')}
          value={notifyChanges}
          onChange={(on) => {
            setNotifyChanges(on);
            applyChanges();
          }}
        />
        {unreachable ? <SettingsMessageRow tone="warning" text={t('notifications.instanceUnreachable')} /> : null}
      </SettingsSection>
      <SettingsSection title={t('notifications.myFriends')} footer={t('notifications.friendsFooter')}>
        <SettingsToggleRow
          label={t('notifications.friends')}
          value={notifyFriends}
          onChange={(on) => {
            setNotifyFriends(on);
            void syncFriendAlerts();
          }}
        />
      </SettingsSection>
      {Platform.OS === 'ios' ? (
        <SettingsSection footer={t('notifications.friendActivityFooter')}>
          <SettingsToggleRow
            label={t('notifications.friendActivity')}
            value={friendActivity}
            onChange={(on) => {
              setFriendActivity(on);
              void syncFriendActivity();
            }}
          />
        </SettingsSection>
      ) : null}
      <SettingsSection footer={t('notifications.encountersFooter')}>
        <SettingsToggleRow label={t('notifications.encounters')} value={notifyEncounters} onChange={setNotifyEncounters} />
      </SettingsSection>
    </SettingsList>
  );
}
