/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#192822', background: '#F5F6F1', tint: '#146858', icon: '#53675A',
    tabIconDefault: '#53675A', tabIconSelected: '#146858', surface: '#FFFFFF',
    surfaceVariant: '#E5ECE5', outline: '#CFD9CF', positive: '#226F58', negative: '#A13C42',
  },
  dark: {
    text: '#EAF4EB', background: '#111B18', tint: '#81DBBF', icon: '#ADBCB2',
    tabIconDefault: '#ADBCB2', tabIconSelected: '#81DBBF', surface: '#1A2722',
    surfaceVariant: '#283A31', outline: '#374B40', positive: '#5CD6AE', negative: '#FF7489',
  },
};

export const PaperThemes = {
  light: {
    dark: false,
    roundness: 8,
    colors: {
      primary: '#146858', onPrimary: '#FFFFFF', primaryContainer: '#C9EFDF', onPrimaryContainer: '#103E33',
      secondary: '#805329', onSecondary: '#FFFFFF', secondaryContainer: '#FAE6D0', onSecondaryContainer: '#412A16',
      tertiary: '#226F58', onTertiary: '#FFFFFF', tertiaryContainer: '#C8F3E4', onTertiaryContainer: '#003829',
      error: '#A13C42', onError: '#FFFFFF', errorContainer: '#FFE0E5', onErrorContainer: '#601827',
      background: '#F5F6F1', onBackground: '#192822', surface: '#FFFFFF', onSurface: '#192822',
      surfaceVariant: '#E5ECE5', onSurfaceVariant: '#4E6056', outline: '#708176', outlineVariant: '#CFD9CF',
      inverseSurface: '#27362D', inverseOnSurface: '#F1F0F7', inversePrimary: '#89DEC3', shadow: '#000000',
      scrim: '#000000', backdrop: 'rgba(20, 20, 30, 0.4)', elevation: { level0: 'transparent', level1: '#F7FAF5', level2: '#F1F6EF', level3: '#EAF1E9', level4: '#E6EEE5', level5: '#E1EBE1' },
    },
  },
  dark: {
    dark: true,
    roundness: 8,
    colors: {
      primary: '#81DBBF', onPrimary: '#062F25', primaryContainer: '#174637', onPrimaryContainer: '#C3F5DC',
      secondary: '#E5BD92', onSecondary: '#3D2B19', secondaryContainer: '#513922', onSecondaryContainer: '#FBE3CB',
      tertiary: '#5CD6AE', onTertiary: '#003829', tertiaryContainer: '#00513D', onTertiaryContainer: '#B7F2DA',
      error: '#FF7489', onError: '#601827', errorContainer: '#812D41', onErrorContainer: '#FFD9DF',
      background: '#111B18', onBackground: '#EAF4EB', surface: '#1A2722', onSurface: '#EAF4EB',
      surfaceVariant: '#283A31', onSurfaceVariant: '#B6C7BC', outline: '#8B9D90', outlineVariant: '#374B40',
      inverseSurface: '#E7E7F0', inverseOnSurface: '#292A34', inversePrimary: '#1B6958', shadow: '#000000',
      scrim: '#000000', backdrop: 'rgba(0, 0, 0, 0.55)', elevation: { level0: 'transparent', level1: '#203029', level2: '#26362E', level3: '#2A3B32', level4: '#2C3E34', level5: '#304337' },
    },
  },
};

export const AppSpacing = { screen: 20, section: 22, card: 16, compact: 10 } as const;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
