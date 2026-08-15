"use client";
// Client: a transient notification queue with auto-dismiss timers and a
// context/hook so any client feature can raise a toast. No feature uses it yet;
// it is part of the shared design system for later steps.
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  CheckmarkCircle20Regular,
  Dismiss16Regular,
  ErrorCircle20Regular,
  Info20Regular,
  Warning20Regular,
} from "@fluentui/react-icons";
import type { SemanticVariant } from "./Badge";
import { cn } from "./cn";

interface ToastItem {
  id: number;
  status: SemanticVariant;
  message: string;
}

interface ToastContextValue {
  /** Show a transient notification. Message must be literal copy only. */
  show: (message: string, status?: SemanticVariant) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

const ICON: Record<SemanticVariant, typeof Info20Regular> = {
  critical: ErrorCircle20Regular,
  warning: Warning20Regular,
  success: CheckmarkCircle20Regular,
  info: Info20Regular,
  neutral: Info20Regular,
};

const ICON_COLOR: Record<SemanticVariant, string> = {
  critical: "text-status-critical",
  warning: "text-status-warning",
  success: "text-status-success",
  info: "text-status-info",
  neutral: "text-tertiary",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message: string, status: SemanticVariant = "info") => {
      const id = Date.now() + Math.random();
      setToasts((current) => [...current, { id, status, message }]);
      setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2"
        role="region"
        aria-label="Notifications"
      >
        {toasts.map((t) => {
          const Icon = ICON[t.status];
          return (
            <div
              key={t.id}
              role="status"
              className="pointer-events-auto flex items-start gap-2 rounded border border-default bg-surface-raised px-3 py-2 shadow-flyout"
            >
              <Icon aria-hidden className={cn("mt-0.5 shrink-0", ICON_COLOR[t.status])} />
              <p className="flex-1 text-body text-secondary">{t.message}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="rounded text-tertiary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Dismiss16Regular aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
