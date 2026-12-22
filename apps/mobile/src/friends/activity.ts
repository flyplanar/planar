import { create } from 'zustand';

interface FriendsActivity {
  /** Goes up when something the screens show has changed, whoever changed it. */
  version: number;
  syncing: boolean;
  /** The last exchange with a relay failed: no network, or a relay that does not answer. */
  offline: boolean;
  /** A flight was made private or visible, and the relay does not know yet. */
  unsent: boolean;
  /**
   * Invitation the app was opened with. Kept here, in memory: its secrets must not end up in a
   * route, which the system may save or log.
   */
  invitation: string | null;
}

export const useFriendsActivity = create<FriendsActivity>()(() => ({ version: 0, syncing: false, offline: false, unsent: false, invitation: null }));

export const friendsChanged = () => useFriendsActivity.setState(({ version }) => ({ version: version + 1 }));
