import { isSharedPassLink, noteSharedPass } from '@/boarding/shared';
import { router } from 'expo-router';
import { useMapSheetState } from '@/components/flights/map-sheet-state';
import { useFriendsActivity } from '@/friends/activity';
import { looksLikeInvitation } from '@/friends/protocol';

const SHEET_GONE_MS = 600;

/**
 * The browser hands the sign-in code back to the session that asked for it: a link arriving here only
 * opens the instance page. An invitation from a friend is set aside for the "Follow" sheet, which the
 * root layout opens: its secrets do not go through a route. A Wallet pass shared with the app waits the same way.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (looksLikeInvitation(path)) {
    useFriendsActivity.setState({ invitation: path });
    return initial ? '/' : null;
  }
  if (isSharedPassLink(path)) {
    noteSharedPass();
    return initial ? '/' : null;
  }
  // A flight opened from a widget or a Live Activity while the sheet of another one is open: the link alone
  // would leave that one there, and a sheet has to be gone before the next can show.
  const flight = !initial && useMapSheetState.getState().sheet !== null && /^(?:planar:\/\/)?\/?(friends\/)?flight\/([^/?#]+)$/.exec(path);
  if (flight) {
    const params = { id: decodeURIComponent(flight[2]!) };
    router.dismissAll();
    setTimeout(() => router.push(flight[1] ? { pathname: '/friends/flight/[id]', params } : { pathname: '/flight/[id]', params }, { withAnchor: true }), SHEET_GONE_MS);
    return null;
  }
  try {
    const url = new URL(path, 'planar://app');
    if (url.protocol === 'planar:' && url.hostname === 'instance') return '/settings/instance';
  } catch {
    // Keep malformed native paths out of Expo Router's unmatched-route screen.
  }
  return path;
}
