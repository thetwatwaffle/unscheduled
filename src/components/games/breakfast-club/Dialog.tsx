import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";

interface DialogProps {
  title: string;
  children: ReactNode;
  /** Escape closes the pop-up when this is given. */
  onClose?: () => void;
  wide?: boolean;
  className?: string;
}
const FOCUSABLE = "button:not([disabled]), [href], input, [tabindex]:not([tabindex='-1'])";

/** A pop-up over the game. Tab stays inside it, and focus goes back to where it was when it closes. */
export function Dialog({ title, children, onClose, wide = false, className = "" }: DialogProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const before = document.activeElement;
    (el.querySelector<HTMLElement>("[data-autofocus]") ?? el).focus({ preventScroll: true });
    const keys = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && close.current) {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const stops = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (!first || !last) {
        e.preventDefault();
        return;
      }
      const at = document.activeElement;
      const outside = !el.contains(at) || at === el;
      if (e.shiftKey ? at === first || outside : at === last || outside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", keys, true);
    return () => {
      document.removeEventListener("keydown", keys, true);
      const back =
        before instanceof HTMLElement && before.isConnected && before !== document.body
          ? before
          : document.querySelector<HTMLElement>(".bc-stage");
      back?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="bc-cover">
      <div
        ref={box}
        className={`bc-dialog ${wide ? "bc-wide" : ""} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h1 id={titleId}>{title}</h1>
        {children}
      </div>
    </div>
  );
}
