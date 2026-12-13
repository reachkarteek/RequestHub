import { Alert, Snackbar } from '@mui/material';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { problemMessage } from './problem';

type Severity = 'success' | 'info' | 'warning' | 'error';
interface Notifier {
  notify: (message: string, severity?: Severity) => void;
  notifyError: (err: unknown) => void;
}

const Ctx = createContext<Notifier>({ notify: () => undefined, notifyError: () => undefined });

/** Global toast handler; notifyError reads Problem Details. */
export function NotifierProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; severity: Severity; key: number } | null>(null);
  const notify = useCallback((text: string, severity: Severity = 'info') => {
    setMsg({ text, severity, key: Date.now() });
  }, []);
  const notifyError = useCallback((err: unknown) => notify(problemMessage(err), 'error'), [notify]);
  return (
    <Ctx.Provider value={{ notify, notifyError }}>
      {children}
      <Snackbar
        key={msg?.key}
        open={!!msg}
        autoHideDuration={6000}
        onClose={() => setMsg(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {msg ? (
          <Alert severity={msg.severity} variant="filled" onClose={() => setMsg(null)}>
            {msg.text}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Ctx.Provider>
  );
}

export const useNotifier = () => useContext(Ctx);
