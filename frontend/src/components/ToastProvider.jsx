import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertIcon, CheckCircleIcon, CloseIcon, InfoIcon } from "./Icons";

const ToastContext = createContext(null);

function toastIcon(type) {
  if (type === "success") return <CheckCircleIcon size={18} />;
  if (type === "error") return <AlertIcon size={18} />;
  return <InfoIcon size={18} />;
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const toastsRef = useRef([]);
  const timersRef = useRef(new Map());
  const nextIdRef = useRef(1);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    const next = toastsRef.current.filter((item) => item.id !== id);
    toastsRef.current = next;
    setToasts(next);
  }, []);

  const scheduleAutoDismiss = useCallback(
    (id, type, duration) => {
      const existingTimer = timersRef.current.get(id);
      if (existingTimer) clearTimeout(existingTimer);
      if (duration === 0) return;

      const ms = duration ?? (type === "error" ? 6000 : 4200);
      const timer = setTimeout(() => {
        dismissToast(id);
      }, ms);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const showToast = useCallback(
    ({ type = "info", title, message = "", duration } = {}) => {
      const normalizedType = type === "success" || type === "error" ? type : "info";
      const existing = toastsRef.current.find(
        (item) => item.type === normalizedType && item.title === title && item.message === message
      );
      if (existing) {
        scheduleAutoDismiss(existing.id, normalizedType, duration);
        return existing.id;
      }

      const id = nextIdRef.current++;
      const current = toastsRef.current;
      if (current.length >= 2) {
        for (const dropped of current.slice(0, current.length - 1)) {
          const timer = timersRef.current.get(dropped.id);
          if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(dropped.id);
          }
        }
      }

      const next = [...current.slice(-1), { id, type: normalizedType, title, message }];
      toastsRef.current = next;
      setToasts(next);
      scheduleAutoDismiss(id, normalizedType, duration);
      return id;
    },
    [scheduleAutoDismiss]
  );

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" role="region" aria-label="Notifications">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast toast-${toast.type}`}
            role={toast.type === "error" ? "alert" : "status"}
            aria-live={toast.type === "error" ? "assertive" : "polite"}
          >
            <div className="toast-icon">{toastIcon(toast.type)}</div>
            <div className="toast-body">
              <div className="toast-title">{toast.title}</div>
              {toast.message && <div className="toast-message">{toast.message}</div>}
            </div>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <CloseIcon size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
