import { useColorScheme } from 'react-native';
import { colors } from '../constants/colors';

export function useColors() {
  const scheme = useColorScheme() ?? 'light';
  return colors[scheme];
}

export function useRadius() {
  return colors.radius;
}
