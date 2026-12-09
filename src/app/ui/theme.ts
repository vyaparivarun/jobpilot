"use client";

import { createTheme, alpha } from "@mui/material/styles";
import { M3, type M3Scheme } from "./m3tokens";

declare module "@mui/material/Button" {
  interface ButtonPropsVariantOverrides {
    tonal: true;
  }
}

declare module "@mui/material/styles" {
  interface Theme {
    m3: M3Scheme;
  }
  interface ThemeOptions {
    m3?: M3Scheme;
  }
}

/** Google Material Design 3 on top of MUI: M3 colour roles, type scale, shapes and component styles. */
export function makeTheme(mode: "light" | "dark") {
  const c: M3Scheme = M3[mode];
  return createTheme({
    m3: c,
    palette: {
      mode,
      primary: { main: c.primary, contrastText: c.onPrimary },
      secondary: { main: c.secondary, contrastText: c.onSecondary },
      success: { main: c.tertiary, contrastText: c.onTertiary },
      error: { main: c.error, contrastText: c.onError },
      background: { default: c.surface, paper: c.surfaceContainerLowest },
      text: { primary: c.onSurface, secondary: c.onSurfaceVariant },
      divider: c.outlineVariant,
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: "Roboto, 'Google Sans', system-ui, sans-serif",
      // M3 type scale
      h1: { fontSize: 45, lineHeight: "52px", fontWeight: 400 }, // display small
      h2: { fontSize: 32, lineHeight: "40px", fontWeight: 400 }, // headline large
      h3: { fontSize: 28, lineHeight: "36px", fontWeight: 400 }, // headline medium
      h4: { fontSize: 24, lineHeight: "32px", fontWeight: 400 }, // headline small
      h5: { fontSize: 22, lineHeight: "28px", fontWeight: 400 }, // title large
      h6: { fontSize: 16, lineHeight: "24px", fontWeight: 500, letterSpacing: 0.15 }, // title medium
      subtitle1: { fontSize: 16, lineHeight: "24px", fontWeight: 500 },
      subtitle2: { fontSize: 14, lineHeight: "20px", fontWeight: 500, letterSpacing: 0.1 }, // title small
      body1: { fontSize: 16, lineHeight: "24px", letterSpacing: 0.5 },
      body2: { fontSize: 14, lineHeight: "20px", letterSpacing: 0.25 },
      caption: { fontSize: 12, lineHeight: "16px", letterSpacing: 0.4 },
      button: { fontSize: 14, lineHeight: "20px", fontWeight: 500, letterSpacing: 0.1, textTransform: "none" },
      overline: { fontSize: 11, lineHeight: "16px", fontWeight: 500, letterSpacing: 0.5 },
    },
    components: {
      MuiCssBaseline: { styleOverrides: { body: { backgroundColor: c.surface } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 20, minHeight: 40, paddingInline: 24 },
          sizeSmall: { minHeight: 32, paddingInline: 16, borderRadius: 16 },
          outlined: { borderColor: c.outline, color: c.primary },
          text: { paddingInline: 12 },
        },
        variants: [
          { props: { variant: "tonal" }, style: { backgroundColor: c.secondaryContainer, color: c.onSecondaryContainer, "&:hover": { backgroundColor: alpha(c.secondaryContainer, 0.85) } } },
        ],
      },
      MuiIconButton: { styleOverrides: { root: { borderRadius: 20 } } },
      MuiFab: { styleOverrides: { root: { borderRadius: 16, boxShadow: "none", textTransform: "none", backgroundColor: c.primaryContainer, color: c.onPrimaryContainer } } },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { borderRadius: 12, backgroundColor: c.surfaceContainerLow, border: `1px solid ${c.outlineVariant}` } },
      },
      MuiPaper: { styleOverrides: { rounded: { borderRadius: 12 } } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 28, backgroundColor: c.surfaceContainerHigh, backgroundImage: "none" } } },
      MuiDrawer: { styleOverrides: { paper: { backgroundColor: c.surfaceContainerLow, backgroundImage: "none" } } },
      MuiMenu: { styleOverrides: { paper: { borderRadius: 4, backgroundColor: c.surfaceContainer } } },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 8, height: 32, fontWeight: 500 },
          outlined: { borderColor: c.outlineVariant },
          sizeSmall: { height: 24 },
        },
      },
      MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: "3px 3px 0 0" } } },
      MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 500, minHeight: 48 } } },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            borderColor: c.outline,
            color: c.onSurface,
            paddingInline: 16,
            minHeight: 40,
            "&.Mui-selected": { backgroundColor: c.secondaryContainer, color: c.onSecondaryContainer, "&:hover": { backgroundColor: c.secondaryContainer } },
          },
        },
      },
      MuiToggleButtonGroup: { styleOverrides: { root: { borderRadius: 20, "& .MuiToggleButton-root:first-of-type": { borderTopLeftRadius: 20, borderBottomLeftRadius: 20 }, "& .MuiToggleButton-root:last-of-type": { borderTopRightRadius: 20, borderBottomRightRadius: 20 } } } },
      MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 4 } } },
      MuiTextField: { defaultProps: { variant: "outlined", fullWidth: true } },
      MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
      MuiLinearProgress: { styleOverrides: { root: { borderRadius: 4, height: 4, backgroundColor: c.secondaryContainer } } },
      MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: c.inverseSurface, color: c.inverseOnSurface, fontSize: 12, borderRadius: 4 } } },
      MuiSnackbarContent: { styleOverrides: { root: { backgroundColor: c.inverseSurface, color: c.inverseOnSurface, borderRadius: 4 } } },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 28,
            minHeight: 56,
            paddingInline: 16,
            "&.Mui-selected": { backgroundColor: c.secondaryContainer, color: c.onSecondaryContainer, "&:hover": { backgroundColor: c.secondaryContainer } },
          },
        },
      },
      MuiAccordion: {
        defaultProps: { disableGutters: true, elevation: 0 },
        styleOverrides: { root: { borderRadius: 12, border: `1px solid ${c.outlineVariant}`, backgroundColor: c.surfaceContainerLow, "&::before": { display: "none" }, "&:not(:last-of-type)": { marginBottom: 12 } } },
      },
    },
  });
}
