/**
 * Material Design 3 colour roles (Google blue baseline). Every surface, container and text colour in the
 * app comes from these roles, so light and dark themes stay consistent.
 */
export const M3 = {
  light: {
    primary: "#0b57d0", onPrimary: "#ffffff", primaryContainer: "#d3e3fd", onPrimaryContainer: "#041e49",
    secondary: "#00639b", onSecondary: "#ffffff", secondaryContainer: "#c2e7ff", onSecondaryContainer: "#001d35",
    tertiary: "#146c2e", onTertiary: "#ffffff", tertiaryContainer: "#c4eed0", onTertiaryContainer: "#072711",
    error: "#b3261e", onError: "#ffffff", errorContainer: "#f9dedc", onErrorContainer: "#410e0b",
    warningContainer: "#ffdfa0", onWarningContainer: "#3f2e00",
    surface: "#f8fafd", surfaceContainerLowest: "#ffffff", surfaceContainerLow: "#f8fafd", surfaceContainer: "#f0f4f9",
    surfaceContainerHigh: "#e9eef6", surfaceContainerHighest: "#dde3ea",
    onSurface: "#1f1f1f", onSurfaceVariant: "#444746", outline: "#747775", outlineVariant: "#c4c7c5",
    inverseSurface: "#303030", inverseOnSurface: "#f2f2f2", inversePrimary: "#a8c7fa", scrim: "#000000",
  },
  dark: {
    primary: "#a8c7fa", onPrimary: "#062e6f", primaryContainer: "#0842a0", onPrimaryContainer: "#d3e3fd",
    secondary: "#7fcfff", onSecondary: "#003355", secondaryContainer: "#004a77", onSecondaryContainer: "#c2e7ff",
    tertiary: "#6dd58c", onTertiary: "#0a3818", tertiaryContainer: "#0f5223", onTertiaryContainer: "#c4eed0",
    error: "#f2b8b5", onError: "#601410", errorContainer: "#8c1d18", onErrorContainer: "#f9dedc",
    warningContainer: "#5c4300", onWarningContainer: "#ffdfa0",
    surface: "#131314", surfaceContainerLowest: "#0e0e0e", surfaceContainerLow: "#1b1b1b", surfaceContainer: "#1e1f20",
    surfaceContainerHigh: "#282a2c", surfaceContainerHighest: "#333537",
    onSurface: "#e3e3e3", onSurfaceVariant: "#c4c7c5", outline: "#8e918f", outlineVariant: "#444746",
    inverseSurface: "#e3e3e3", inverseOnSurface: "#303030", inversePrimary: "#0b57d0", scrim: "#000000",
  },
} as const;
export type M3Scheme = { [K in keyof (typeof M3)["light"]]: string };
