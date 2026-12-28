import type { PrismThemeOverrides } from '@omnitron-dev/prism/core';

export const kyseraTheme: PrismThemeOverrides = ({ mode }) => ({
  palette: {
    primary: { main: mode === 'dark' ? '#68dfbc' : '#086549' },
    secondary: { main: mode === 'dark' ? '#b3b1ff' : '#5440a1' },
    background: { default: mode === 'dark' ? '#101b1b' : '#f8faf7', paper: mode === 'dark' ? '#152423' : '#ffffff', neutral: mode === 'dark' ? '#1d302e' : '#ebf2ef' },
    text: { primary: mode === 'dark' ? '#eef9f6' : '#142e2b', secondary: mode === 'dark' ? '#afc5bf' : '#536760' },
    divider: mode === 'dark' ? '#2c4541' : '#d5e3dd',
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        mark: {
          color: 'inherit',
          backgroundColor: mode === 'dark' ? '#68dfbc33' : '#08654924',
          borderRadius: 2,
        },
      },
    },
    MuiBackdrop: { styleOverrides: { root: { backdropFilter: 'blur(4px)' } } },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Inter Variable", "Inter Variable Local", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    button: { textTransform: 'none', fontWeight: 600 },
  },
});
