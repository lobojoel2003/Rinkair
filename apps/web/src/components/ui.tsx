import type { Level } from '@rinkair/rules';
import type { ComponentChildren } from 'preact';
import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { errorMessage } from '../lib/api';
import { LEVEL_TEXT } from '../lib/format';
import { Icon, type IconName } from './icons';

export const LEVEL_ICON: Record<Level, IconName> = { green: 'ok', amber: 'warning', red: 'alarm' };

export function LevelPill({ level, label }: { level: Level | null; label?: string }) {
  if (!level) return <span class="level-pill level-none">No reading</span>;
  return (
    <span class={`level-pill level-${level}`}>
      <Icon name={LEVEL_ICON[level]} />
      {label ?? LEVEL_TEXT[level].short}
    </span>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status">
      <div class="spinner" />
      <span class="sr-only">{label}</span>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div class="alert row between" role="alert">
      <span>{errorMessage(error)}</span>
      {onRetry ? (
        <button class="btn-small btn-secondary" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children?: ComponentChildren;
}) {
  return (
    <div class="empty">
      <Icon name={icon} class="empty-icon" />
      <h3>{title}</h3>
      {children ? <div style="margin-top:8px">{children}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ toast */
const ToastContext = createContext<(message: string) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ComponentChildren }) {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const show = (m: string) => {
    setMessage(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(null), 4000);
  };
  return (
    <ToastContext.Provider value={show}>
      {children}
      {message ? (
        <div class="toast" role="status" aria-live="polite">
          {message}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

/* ----------------------------------------------------------------- dialog */
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <div class="dialog-body">
        <div class="row between nowrap">
          <h2>{title}</h2>
          <button class="btn-ghost btn-small" type="button" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {open ? children : null}
      </div>
    </dialog>
  );
}

/** Button that runs an async action, shows progress and reports errors. */
export function AsyncButton({
  onClick,
  children,
  class: className,
  disabled,
  type = 'button',
}: {
  onClick: () => Promise<unknown>;
  children: ComponentChildren;
  class?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
}) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <button
      type={type}
      class={className}
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onClick();
        } catch (err) {
          toast(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
    </button>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const toast = useToast();
  return (
    <label class="field">
      {label}
      <div class="row nowrap">
        <input readOnly value={value} onFocus={(e) => (e.target as HTMLInputElement).select()} />
        <button
          type="button"
          class="btn-secondary"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              toast('Copied');
            } catch {
              toast('Select the text and copy it');
            }
          }}
        >
          <Icon name="copy" />
        </button>
      </div>
    </label>
  );
}
