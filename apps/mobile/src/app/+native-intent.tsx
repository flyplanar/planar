import { useFriendsActivity } from '@/friends/activity';
import { looksLikeInvitation } from '@/friends/protocol';

/**
 * The browser hands the sign-in code back to the session that asked for it: a link arriving here only
 * opens the instance page. An invitation from a friend is set aside for the "Follow" sheet, which the
 * root layout opens: its secrets do not go through a route.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (looksLikeInvitation(path)) {
    useFriendsActivity.setState({ invitation: path });
    return initial ? '/' : null;
  }
  try {
    const url = new URL(path, 'planar://app');
    if (url.protocol === 'planar:' && url.hostname === 'instance') return '/settings/instance';
  } catch {
    // Keep malformed native paths out of Expo Router's unmatched-route screen.
  }
  return path;
}
