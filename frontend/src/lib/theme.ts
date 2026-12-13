import { alpha, createTheme } from '@mui/material/styles';
import type {} from '@mui/x-data-grid/themeAugmentation';
import { PALETTE as P } from './brand';

const font = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** RequestHub theme — React brand palette with accessible contrast on light surfaces. */
export const theme = createTheme({
  palette: {
    mode: 'light',
    // main is the deeper React blue so text/links pass WCAG AA on both white and the canvas grey.
    primary: { main: P.blueDark, dark: P.blueDeep, light: P.blue, contrastText: '#FFFFFF' },
    secondary: { main: P.cyan, dark: P.cyanSoft, contrastText: P.ink },
    info: { main: '#2F80ED' },
    success: { main: '#13845F' },
    warning: { main: '#C25B00' },
    error: { main: '#D1373F' },
    background: { default: P.canvas, paper: '#FFFFFF' },
    text: { primary: P.ink, secondary: P.muted },
    divider: P.line,
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: font,
    h4: { fontWeight: 800, letterSpacing: '-0.02em' },
    h5: { fontWeight: 750, letterSpacing: '-0.015em' },
    h6: { fontWeight: 700 },
    subtitle1: { fontWeight: 650 },
    button: { textTransform: 'none', fontWeight: 650 },
    overline: { fontWeight: 700, letterSpacing: '0.08em' },
  },
  shadows: [
    'none',
    '0 1px 2px rgba(16,24,40,0.06)',
    '0 1px 3px rgba(16,24,40,0.08), 0 1px 2px rgba(16,24,40,0.04)',
    '0 4px 8px -2px rgba(16,24,40,0.08), 0 2px 4px -2px rgba(16,24,40,0.04)',
    '0 12px 16px -4px rgba(16,24,40,0.08), 0 4px 6px -2px rgba(16,24,40,0.03)',
    ...Array(20).fill('0 20px 24px -4px rgba(16,24,40,0.10), 0 8px 8px -4px rgba(16,24,40,0.04)'),
  ] as never,
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { backgroundColor: P.canvas, WebkitFontSmoothing: 'antialiased' },
        '::selection': { backgroundColor: alpha(P.cyan, 0.35) },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundImage: 'none' },
        outlined: { borderColor: P.line },
        elevation0: { border: `1px solid ${P.line}` },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 8, paddingInline: 16 },
        containedPrimary: {
          background: `linear-gradient(135deg, ${P.blue} 0%, ${P.blueDark} 100%)`,
          '&:hover': { background: P.blueDeep },
        },
        outlined: { borderColor: P.line, '&:hover': { borderColor: P.blue, backgroundColor: alpha(P.blue, 0.04) } },
      },
    },
    MuiTextField: { defaultProps: { fullWidth: true, size: 'small' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: '#FFFFFF',
          '& .MuiOutlinedInput-notchedOutline': { borderColor: P.line },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: alpha(P.blue, 0.5) },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: P.blue, boxShadow: `0 0 0 3px ${alpha(P.cyan, 0.25)}` },
        },
      },
    },
    MuiChip: { styleOverrides: { root: { fontWeight: 600, borderRadius: 6 } } },
    MuiTab: { styleOverrides: { root: { fontWeight: 650, minHeight: 44 } } },
    MuiTabs: { styleOverrides: { indicator: { height: 3, borderRadius: 3, backgroundColor: P.blue } } },
    MuiTableHead: {
      styleOverrides: { root: { '& .MuiTableCell-head': { color: P.muted, fontWeight: 700, backgroundColor: '#FAFBFC' } } },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 14 } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 10 } } },
    MuiDataGrid: {
      styleOverrides: {
        root: { border: `1px solid ${P.line}`, borderRadius: 12, backgroundColor: '#FFFFFF' },
        columnHeaders: { backgroundColor: '#FAFBFC' },
        columnHeaderTitle: { fontWeight: 700, color: P.muted },
        row: { '&:hover': { backgroundColor: alpha(P.cyan, 0.08) } },
      },
    },
  },
});
