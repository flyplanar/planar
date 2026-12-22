import { NetworkRequestError } from '@/network/request';
import { RelayError } from './relay';
import { AlreadySharedError, OwnInvitationError, TooManyFriendsError } from './sync';

/** What to tell the user when sharing or following fails. */
export function friendErrorKey(error: unknown) {
  if (error instanceof TooManyFriendsError) return 'friends.error.tooMany' as const;
  if (error instanceof AlreadySharedError) return 'friends.error.already' as const;
  if (error instanceof OwnInvitationError) return 'friends.error.own' as const;
  if (error instanceof NetworkRequestError) return 'friends.error.network' as const;
  if (error instanceof RelayError) {
    if (error.refusal === 'used') return 'friends.error.used' as const;
    if (error.refusal === 'gone' || error.refusal === 'unknown') return 'friends.error.gone' as const;
    if (error.refusal === 'full') return 'friends.error.full' as const;
    if (error.refusal === 'later') return 'friends.error.later' as const;
  }
  return 'friends.error.other' as const;
}
