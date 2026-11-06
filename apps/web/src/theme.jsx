import { ThemeProvider, createTheme } from '@mui/material/styles';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterLuxon } from '@mui/x-date-pickers/AdapterLuxon';
import { esES } from '@mui/x-date-pickers/locales';

export const theme = createTheme({
  palette: {
    primary: { main: '#13C2E4', dark: '#05758C', light: '#80F0F8', contrastText: '#062E3B' },
    secondary: { main: '#5CE1F2', contrastText: '#062E3B' },
    text: { primary: '#123747', secondary: '#526C79' },
    background: { default: '#F4FBFD', paper: '#FFFFFF' },
    divider: '#D8E9EF',
    error: { main: '#B32D35' },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"DM Sans", sans-serif',
    button: { textTransform: 'none', fontWeight: 700 },
    h6: { fontFamily: 'Manrope, sans-serif', fontWeight: 750 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 12, minHeight: 48, gap: 9, padding: '12px 22px', fontSize: 14 },
        outlined: { borderColor: '#B8D5DF', color: '#123747', backgroundColor: '#FFFFFF' },
        text: { color: '#05758C' },
      },
    },
    MuiTextField: { defaultProps: { fullWidth: true, variant: 'outlined' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          backgroundColor: '#FFFFFF',
          borderRadius: 12,
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#05758C' },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#05758C' },
        },
        notchedOutline: { borderColor: '#BCD5DF' },
        input: { fontSize: 14, padding: '15px 16px' },
      },
    },
    MuiInputLabel: {
      styleOverrides: { root: { color: '#526C79', '&.Mui-focused': { color: '#05758C' } } },
    },
    MuiFormHelperText: {
      styleOverrides: { root: { marginLeft: 0, marginRight: 0, lineHeight: 1.6 } },
    },
    MuiDialog: {
      styleOverrides: { paper: { borderRadius: 22, backgroundImage: 'none' } },
    },
    MuiAlert: {
      styleOverrides: { root: { borderRadius: 12, alignItems: 'center', fontSize: 14 } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: '#E2EEF3' },
        head: { background: '#EFF9FC', fontWeight: 700, color: '#345564' },
      },
    },
    MuiCheckbox: {
      styleOverrides: { root: { color: '#718F9C', '&.Mui-checked': { color: '#05758C' } } },
    },
    MuiRadio: {
      styleOverrides: { root: { color: '#718F9C', '&.Mui-checked': { color: '#05758C' } } },
    },
  },
});

export default function AppTheme({ children }) {
  return (
    <ThemeProvider theme={theme}>
      <LocalizationProvider
        dateAdapter={AdapterLuxon}
        adapterLocale="es-MX"
        localeText={{
          ...esES.components.MuiLocalizationProvider.defaultProps.localeText,
          day: 'Día',
          weekDay: 'Día de la semana',
          okButtonLabel: 'Aceptar',
          startDate: 'Fecha de inicio',
          startTime: 'Hora de inicio',
          endDate: 'Fecha de fin',
          endTime: 'Hora de fin',
        }}
      >
        {children}
      </LocalizationProvider>
    </ThemeProvider>
  );
}
