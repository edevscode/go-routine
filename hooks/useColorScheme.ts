import { useColorScheme as _useColorScheme } from 'react-native';
import { Colors } from '../constants/theme';

export function useColorScheme() {
  const scheme = _useColorScheme() ?? 'light';
  return { scheme, colors: Colors[scheme] };
}
