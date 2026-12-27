import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { friendColor } from '@/components/friends/avatar';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import type { FlightRow } from '@/db/flights';
import { useFriendsActivity } from '@/friends/activity';
import { encountersOf, type FriendEncounter } from '@/friends/encounters';
import { openFriendFlight } from '@/friends/use-friends';
import { encounterText } from '@/notifications/encounter-alerts';

/** Friends on this flight, or in one of its airports at the same time. Once it is over, only those who were on board. */
export function EncountersSection({ flight, over }: { flight: FlightRow; over: boolean }) {
  const { t } = useTranslation();
  const version = useFriendsActivity((s) => s.version);
  const [found, setFound] = useState<{ version: number; encounters: FriendEncounter[] } | null>(null);
  useEffect(() => {
    let active = true;
    encountersOf([flight])
      .then((encounters) => active && setFound({ version, encounters }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [flight, version]);
  const encounters = (found?.encounters ?? []).filter(({ kind }) => !over || kind === 'flight');
  if (!encounters.length) return null;
  return (
    <SheetSection title={t('encounters.section')}>
      {encounters.map((encounter) => (
        <SheetRow
          key={encounter.friendFlightId}
          icon={{ ios: encounter.kind === 'flight' ? 'airplane' : 'person.2.fill', fallback: '●', color: friendColor(encounter.friendId) }}
          label={over ? t('encounters.wasAboard', { name: encounter.friendName }) : encounterText(encounter)}
          chevron
          onPress={() => openFriendFlight(encounter.friendFlightId)}
        />
      ))}
    </SheetSection>
  );
}
