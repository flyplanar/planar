import { StyleSheet, Text, View } from 'react-native';

/** Dark enough for white initials, in both themes. */
const COLORS = ['#D93A5E', '#2F6BE0', '#1D8299', '#23854A', '#B5620A', '#A93C78', '#7550D0'] as const;

/** A colour that stays with this friend on this phone. */
export function friendColor(friendId: string): string {
  let hash = 0;
  for (let i = 0; i < friendId.length; i++) hash = (hash * 31 + friendId.charCodeAt(i)) >>> 0;
  return COLORS[hash % COLORS.length]!;
}

export const initialOf = (name: string): string => [...name.trim()][0]?.toLocaleUpperCase() ?? '?';

export function FriendAvatar({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: friendColor(id) }]}
    >
      <Text allowFontScaling={false} style={[styles.initial, { fontSize: size * 0.44, lineHeight: size * 0.56 }]}>
        {initialOf(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  initial: { color: '#FFFFFF', fontWeight: '700', textAlign: 'center' },
});
