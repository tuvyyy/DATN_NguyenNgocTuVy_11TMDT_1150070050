import React, { useEffect, useState } from "react";
import { ArrowRight, Minus } from "lucide-react";
import { toast } from "react-toastify";
import { DEMO_STEP_EVENT, clearDemoStep, readDemoOrder, readDemoStep } from "../utils/demoFlow";
import DemoAutoRun from "./DemoAutoRun";

// Floating button at the bottom right that opens the sign-in page for the next role.
// It can be collapsed to a small round button, never dismissed, so the presenter cannot lose it.
export default function DemoNextStep() {
  const [step, setStep] = useState(readDemoStep);
  const [collapsed, setCollapsed] = useState(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const update = () => {
      setStep(readDemoStep());
      setCollapsed(false);
      setRunning(false);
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

  const order = step.id === "order" ? readDemoOrder() : null;
  const showResults = () => {
    clearDemoStep();
    window.dispatchEvent(new CustomEvent("dvkt-updated", { detail: { showResults: true } }));
    toast.success("Đã có kết quả. Bác sĩ đọc kết quả rồi kết luận.");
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
    <div data-demo-helper className="fixed bottom-5 right-5 z-[1040] overflow-hidden rounded-xl bg-emerald-600 text-white shadow-2xl ring-4 ring-emerald-200">
      {order && <DemoAutoRun key={order.orders.map((item) => item.id).join("-")} order={order} onRunning={setRunning} onDone={showResults} />}
      {!running && (
        <div className="flex items-stretch">
          <button type="button" onClick={goNext} className="flex flex-1 items-center gap-3 px-5 py-3 text-left transition hover:bg-emerald-700">
            <span className="flex-1">
              <span className="block text-xs font-medium text-emerald-50">{order ? "Hoặc làm từng vai" : step.done}</span>
              <span className="block text-sm font-bold">Tiếp theo: {step.label}</span>
            </span>
            <ArrowRight size={20} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setCollapsed(true)} aria-label="Thu nhỏ nút chuyển bước"
            className="border-l border-emerald-500 px-2.5 transition hover:bg-emerald-700">
            <Minus size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
