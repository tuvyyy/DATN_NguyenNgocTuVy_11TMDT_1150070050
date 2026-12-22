import React, { useEffect, useState } from "react";
import { ArrowRight, Minus } from "lucide-react";
import { DEMO_STEP_EVENT, clearDemoStep, readDemoStep } from "../utils/demoFlow";

// Floating button at the bottom right that opens the sign-in page for the next role.
// It can be collapsed to a small round button, never dismissed, so the presenter cannot lose it.
export default function DemoNextStep() {
  const [step, setStep] = useState(readDemoStep);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const update = () => {
      setStep(readDemoStep());
      setCollapsed(false);
    };
    window.addEventListener(DEMO_STEP_EVENT, update);
    return () => window.removeEventListener(DEMO_STEP_EVENT, update);
  }, []);

  if (!step) return null;

  // A full page load drops whatever the previous role still had in memory.
  const goNext = () => {
    clearDemoStep();
    window.location.assign(step.url);
  };

  if (collapsed) {
    return (
      <button type="button" onClick={() => setCollapsed(false)} aria-label="Mở lại nút chuyển bước" title={`Tiếp theo: ${step.label}`}
        className="fixed bottom-5 right-5 z-[1040] flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xl ring-4 ring-emerald-200 transition hover:bg-emerald-700">
        <ArrowRight size={20} aria-hidden="true" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-5 right-5 z-[1040] flex items-stretch overflow-hidden rounded-xl bg-emerald-600 text-white shadow-2xl ring-4 ring-emerald-200">
      <button type="button" onClick={goNext} className="flex items-center gap-3 px-5 py-3 text-left transition hover:bg-emerald-700">
        <span>
          <span className="block text-xs font-medium text-emerald-50">{step.done}</span>
          <span className="block text-sm font-bold">Tiếp theo: {step.label}</span>
        </span>
        <ArrowRight size={20} aria-hidden="true" />
      </button>
      <button type="button" onClick={() => setCollapsed(true)} aria-label="Thu nhỏ nút chuyển bước"
        className="border-l border-emerald-500 px-2.5 transition hover:bg-emerald-700">
        <Minus size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
