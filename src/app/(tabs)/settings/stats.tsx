import { useTranslation } from 'react-i18next';
import { SettingsChoiceRow, SettingsIntro, SettingsList, SettingsSection } from '@/components/kit/settings-list';
import { MAX_PINNED, placeOf, STAT_GROUPS, statsAt, type StatPlace } from '@/logbook/stats-list';
import { useSettings } from '@/settings/store';

/** Where each statistic goes: pinned to the logbook, on the page of the others, or nowhere. */
export default function StatsSettingsScreen() {
  const { t } = useTranslation();
  const { statPlaces, setStatPlace } = useSettings();
  const pinned = statsAt(statPlaces, 'pinned').length;

  return (
    <SettingsList>
      <SettingsIntro text={t('stats.settingsIntro', { count: pinned, max: MAX_PINNED })} />
      {STAT_GROUPS.map((group) => (
        <SettingsSection key={group.id} title={t(`stats.groups.${group.id}`)}>
          {group.stats.map((stat) => {
            const place = placeOf(statPlaces, stat);
            // With five stats pinned, the choice comes back once one of them is moved.
            const places: StatPlace[] = place === 'pinned' || pinned < MAX_PINNED ? ['pinned', 'more', 'off'] : ['more', 'off'];
            return (
              <SettingsChoiceRow
                key={stat}
                label={t(`stats.items.${stat}`)}
                options={places.map((value) => ({ value, label: t(`stats.places.${value}`) }))}
                value={place}
                onChange={(value) => setStatPlace(stat, value)}
              />
            );
          })}
        </SettingsSection>
      ))}
    </SettingsList>
  );
}
