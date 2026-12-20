import { useColorScheme } from 'react-native';
import { palette, type Colors, type Scheme } from './tokens';

export function useTheme(): { scheme: Scheme; colors: Colors } {
  const scheme: Scheme = useColorScheme() === 'light' ? 'light' : 'dark';
  return { scheme, colors: palette[scheme] };
}
