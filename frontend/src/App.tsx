import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider';
import { NotifierProvider } from './lib/notifier';
import { theme } from './lib/theme';
import { router } from './routes';
import { ApiError } from './lib/problem';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <QueryClientProvider client={queryClient}>
        <NotifierProvider>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </NotifierProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
