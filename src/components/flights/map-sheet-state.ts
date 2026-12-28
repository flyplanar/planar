/**
 * What the Flights and Friends tabs have in common, so that going from one to the other looks like one
 * screen changing its content: the hidden tab keeps the camera and the sheet where the visible one has them.
 */
import { create } from 'zustand';
import type { MapFrame } from '@/map/frame';

export type MapTab = 'flights' | 'friends';

export const useMapSheetState = create<{
  /** The one of the two tabs seen last. */
  shown: MapTab | null;
  /** The list is pulled down. */
  collapsed: boolean;
  camera: MapFrame | null;
  /** The tab whose flight sheet is open. */
  sheet: MapTab | null;
}>()(() => ({ shown: null, collapsed: false, camera: null, sheet: null }));

export const setCollapsed = (collapsed: boolean): void => useMapSheetState.setState({ collapsed });
export const setSharedCamera = (camera: MapFrame): void => useMapSheetState.setState({ camera });
