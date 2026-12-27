import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

interface ToastState {
  message: string;
  withUndo: boolean;
  onAction?: () => void | Promise<void>;
  visible: boolean;
}

interface ToastContextType {
  showToast: (opts: {
    message: string;
    actionLabel?: string;
    onAction?: () => void | Promise<void>;
  }) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState>({
    message: '',
    withUndo: false,
    visible: false,
  });
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (opts: { message: string; actionLabel?: string; onAction?: () => void | Promise<void> }) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      const hasAction = Boolean(opts.onAction);
      setToast({
        message: opts.message,
        withUndo: hasAction,
        onAction: opts.onAction,
        visible: true,
      });
      timerRef.current = window.setTimeout(() => {
        setToast((prev) => ({ ...prev, visible: false }));
      }, hasAction ? 4200 : 2500);
    },
    []
  );

  const handleUndo = async () => {
    const action = toast.onAction;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setToast((prev) => ({ ...prev, visible: false }));
    if (action) await action();
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-[calc(104px+env(safe-area-inset-bottom,0px))] left-1/2 z-[90] flex max-w-[calc(100vw-32px)] items-center gap-3 whitespace-nowrap rounded-[14px] border-2 px-4 py-2.5 text-[13px] font-semibold transition-all duration-200 md:bottom-[22px]"
        style={{
          background: 'var(--ink)',
          color: 'var(--surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow)',
          transform: toast.visible ? 'translate(-50%, 0)' : 'translate(-50%, 100px)',
          opacity: toast.visible ? 1 : 0,
          pointerEvents: toast.visible ? 'auto' : 'none',
        }}
      >
        <span>{toast.message}</span>
        {toast.withUndo && (
          <button
            type="button"
            onClick={handleUndo}
            className="cursor-pointer rounded-lg border-0 px-3 py-1 text-xs font-bold text-white"
            style={{ background: 'var(--sage)' }}
          >
            Undo
          </button>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
