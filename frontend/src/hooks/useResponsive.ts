import { useWindowDimensions } from 'react-native';
import { BREAKPOINTS, SPACING } from '../theme/tokens';

export function useResponsive() {
  const { width, height } = useWindowDimensions();

  const isDesktop = width >= BREAKPOINTS.desktop;
  const isTablet = width >= BREAKPOINTS.tablet && width < BREAKPOINTS.desktop;
  const isMobile = width < BREAKPOINTS.tablet;

  const pagePadding = isDesktop ? SPACING.xxl : isTablet ? SPACING.xl : SPACING.md;

  return {
    width,
    height,
    isMobile,
    isTablet,
    isDesktop,
    pagePadding,
  };
}
