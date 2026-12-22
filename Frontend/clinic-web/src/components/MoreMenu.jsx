import React, { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";

// Less used actions behind one "…" button. `items`: { id, icon, label, onClick, disabled, danger }.
export default function MoreMenu({ items, label = "Thao tác khác" }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!boxRef.current?.contains(event.target)) setOpen(false);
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

  return (
    <div ref={boxRef} className="relative">
      <button type="button" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-100 ${open ? "bg-slate-100" : "bg-white"}`}>
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1.5 w-52 rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
          {items.map(({ id, icon: Icon, label: text, onClick, disabled, danger }) => (
            <button key={id} type="button" role="menuitem" disabled={disabled} onClick={() => { setOpen(false); onClick(); }}
              className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                danger ? "mt-1 border-t border-slate-100 text-red-600 enabled:hover:bg-red-50" : "text-slate-700 enabled:hover:bg-slate-100"
              }`}>
              <Icon size={16} aria-hidden="true" /> {text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
