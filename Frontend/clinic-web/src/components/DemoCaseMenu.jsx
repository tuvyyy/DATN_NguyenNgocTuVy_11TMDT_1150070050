import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Shuffle } from "lucide-react";

const MENU_WIDTH = 352;
const GAP = 8;

// Presentation helper: one button that opens a list of prepared business cases.
// Each case shows what the committee should see, so the presenter can read it out.
// The list renders in a portal so modals with hidden overflow never clip it.
export default function DemoCaseMenu({ label, cases, onPick, disabled = false, compact = false, className = "" }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const place = () => {
      const rect = buttonRef.current.getBoundingClientRect();
      const menuHeight = menuRef.current?.offsetHeight || 0;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = menuHeight > 0 && spaceBelow < menuHeight + GAP && rect.top > spaceBelow;
      const width = Math.min(MENU_WIDTH, window.innerWidth - 2 * GAP);
      const left = Math.min(Math.max(GAP, rect.right - width), window.innerWidth - width - GAP);
      setPosition({
        left,
        width,
        top: openUp ? Math.max(GAP, rect.top - menuHeight - GAP) : rect.bottom + GAP,
        maxHeight: Math.max(160, (openUp ? rect.top : spaceBelow) - 2 * GAP),
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, position?.width]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!buttonRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const toggle = () => {
    setPosition(null);
    setOpen((value) => !value);
  };

  return (
    <div className={`inline-flex ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 font-bold text-violet-700 transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-60 ${
          compact ? "px-2.5 py-1.5 text-xs" : "px-4 py-2 text-sm"
        }`}
      >
        <Shuffle size={compact ? 13 : 15} aria-hidden="true" />
        {label}
        <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              zIndex: 10000,
              left: position?.left ?? 0,
              top: position?.top ?? 0,
              width: position?.width ?? MENU_WIDTH,
              maxHeight: position?.maxHeight,
              visibility: position ? "visible" : "hidden",
            }}
            className="overflow-y-auto rounded-xl border border-violet-100 bg-white p-1.5 shadow-2xl"
          >
            <div className="px-3 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wide text-violet-500">Chọn tình huống</div>
            {cases.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onPick(item);
                }}
                className="flex w-full gap-2.5 rounded-lg px-3 py-2 text-left transition hover:bg-violet-50"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-100 text-[11px] font-bold text-violet-700">
                  {index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800">{item.title}</span>
                  {item.expect && <span className="mt-0.5 block text-xs leading-snug text-slate-500">{item.expect}</span>}
                </span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
