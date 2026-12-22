import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Share } from 'react-native';
import { DEBUG_TOOLS } from '@/debug';
import { takeLastCrash } from './last-crash';

/** After a crash, offer testers to share its report. Nothing is sent without their action. */
export function useCrashNotice(): void {
  const { t } = useTranslation();
  useEffect(() => {
    if (!DEBUG_TOOLS) return;
    const report = takeLastCrash();
    if (!report) return;
    Alert.alert(t('crash.noticeTitle'), report.split('\n')[1], [
      { text: t('crash.dismiss'), style: 'cancel' },
      { text: t('crash.share'), onPress: () => void Share.share({ message: report }).catch(() => undefined) },
    ]);
    // Once per launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
