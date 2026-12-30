import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { NavIcon, type IconName } from "./NavIcon";

/** An icon button in the header that opens a small panel under it. */
export function Popover({
  icon,
  label,
  className = "",
  panelClassName = "",
  children,
}: {
  icon: IconName;
  label: string;
  className?: string;
  panelClassName?: string;
  /** Gets a function that closes the panel and gives the focus back to the button. */
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          close();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`btn-ghost header-icon ${open ? "bg-slate-800 text-slate-50" : ""}`}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <NavIcon name={icon} />
      </button>
      {open && (
        <div
          id={panelId}
          className={`header-menu absolute right-0 top-full mt-3 max-h-[calc(100dvh-10.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain border-2 border-slate-700 bg-slate-900 p-2 ${panelClassName}`}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
