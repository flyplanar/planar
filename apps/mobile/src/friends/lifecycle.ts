import { AppState } from 'react-native';

/** Friends are brought up to date when the app opens or comes back, once its own screens are up. */
async function refresh(): Promise<void> {
  const { refreshFriends } = await import('./sync');
  await refreshFriends();
}

let timer: ReturnType<typeof setTimeout> | null = null;
function soon(delayMs: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (AppState.currentState === 'active') void refresh().catch(() => undefined);
  }, delayMs);
}

soon(2_500);
AppState.addEventListener('change', (state) => {
  if (state === 'active') soon(800);
});
