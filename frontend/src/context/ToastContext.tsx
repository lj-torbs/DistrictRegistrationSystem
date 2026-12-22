import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  variant: ToastVariant;
  title: string;
  description?: string;
}

interface ToastContextValue {
  toast: {
    success: (title: string, description?: string) => void;
    error: (title: string, description?: string) => void;
    warning: (title: string, description?: string) => void;
    info: (title: string, description?: string) => void;
  };
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

let nextToastId = 1;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (variant: ToastVariant, title: string, description?: string) => {
      const id = nextToastId++;
      setToasts((prev) => [...prev.slice(-4), { id, variant, title, description }]);
      window.setTimeout(() => {
        dismiss(id);
      }, variant === 'error' ? 6000 : 4200);
    },
    [dismiss]
  );

  const toast = useMemo(
    () => ({
      success: (title: string, description?: string) => push('success', title, description),
      error: (title: string, description?: string) => push('error', title, description),
      warning: (title: string, description?: string) => push('warning', title, description),
      info: (title: string, description?: string) => push('info', title, description),
    }),
    [push]
  );

  const styles: Record<
    ToastVariant,
    { border: string; icon: React.ReactNode; iconWrap: string }
  > = {
    success: {
      border: 'border-emerald-200',
      iconWrap: 'bg-emerald-50 text-emerald-600',
      icon: <CheckCircle2 className="h-5 w-5" />,
    },
    error: {
      border: 'border-rose-200',
      iconWrap: 'bg-rose-50 text-rose-600',
      icon: <AlertCircle className="h-5 w-5" />,
    },
    warning: {
      border: 'border-amber-200',
      iconWrap: 'bg-amber-50 text-amber-600',
      icon: <TriangleAlert className="h-5 w-5" />,
    },
    info: {
      border: 'border-sky-200',
      iconWrap: 'bg-sky-50 text-sky-600',
      icon: <Info className="h-5 w-5" />,
    },
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed left-4 right-4 top-4 z-[100] flex max-w-sm flex-col gap-2.5 sm:left-auto sm:w-full"
      >
        {toasts.map((item) => {
          const st = styles[item.variant];
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${st.border} bg-white p-3.5 shadow-lg ring-1 ring-slate-900/5 animate-toast-in transition-all duration-200`}
            >
              <div className={`mt-0.5 rounded-lg p-1.5 ${st.iconWrap}`}>{st.icon}</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx.toast;
}
