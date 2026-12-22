export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const url = new URL(path, 'planar://app');
    if (url.protocol === 'planar:' && url.hostname === 'instance') return '/';
  } catch {
    // Keep malformed native paths out of Expo Router's unmatched-route screen.
  }
  return path;
}
