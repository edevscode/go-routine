import { useWindowDimensions } from 'react-native';

const BASE_WIDTH = 390; // reference screen (standard Android)

export function useScale() {
  const { width, height } = useWindowDimensions();
  const ratio = width / BASE_WIDTH;

  // Scale a size relative to screen width, clamped between min/max
  function s(size: number, min = 0.78, max = 1.1): number {
    return Math.round(size * Math.min(max, Math.max(min, ratio)));
  }

  const isSmall = width < 360;
  const isTiny = width < 320;

  return { width, height, s, isSmall, isTiny };
}
