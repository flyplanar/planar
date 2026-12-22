/** The browser hands the sign-in code back to the session that asked for it: a link arriving here only opens the instance page. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path, 'planar://app');
    if (url.protocol === 'planar:' && url.hostname === 'instance') return '/settings/instance';
  } catch {
    // Keep malformed native paths out of Expo Router's unmatched-route screen.
  }
  return path;
}
