import { ScrollView, StyleSheet } from 'react-native';

/**
 * Empty scroll view for tab screens that do not scroll (maps, instruments), placed first in the
 * screen. iOS ties the glass tab bar to the screen's scroll view: without one, the bar keeps its
 * light or dark look when the system theme changes.
 */
export function TabBarAnchor() {
  return <ScrollView style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
}
