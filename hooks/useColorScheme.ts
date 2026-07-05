import { useTheme } from '../contexts/ThemeContext';
import { Colors } from '../constants/theme';

export function useColorScheme() {
  const { scheme, preference, setPreference } = useTheme();
  return { scheme, colors: Colors[scheme], preference, setPreference };
}
