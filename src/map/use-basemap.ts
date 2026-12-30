import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/use-theme';
import { ensureOfflineMap } from './offline-assets';
import { buildBasemapStyle, type StylePacks } from './style';

/** Offline basemap style for the current theme and language, with optional downloaded packs. */
export function useBasemap(packs: StylePacks = {}): { style: StyleSpecification | null; error: string | null } {
  const { scheme } = useTheme();
  const { i18n } = useTranslation();
  const [state, setState] = useState<{ style: StyleSpecification | null; error: string | null }>({ style: null, error: null });
  const world = packs.world ?? null;
  const corridor = packs.corridor ?? null;
  const detail = packs.detail ?? false;
  useEffect(() => {
    let cancelled = false;
    ensureOfflineMap()
      .then((m) => !cancelled && setState({ style: buildBasemapStyle(m, scheme, i18n.language, { world, corridor, detail }), error: null }))
      .catch((e: unknown) => !cancelled && setState({ style: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      cancelled = true;
    };
  }, [scheme, i18n.language, world, corridor, detail]);
  return state;
}
