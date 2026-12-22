import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Loader2, Play } from "lucide-react";
import { AUTO_RUN_STEPS, autoRunError, runDemoMiddleSteps } from "../utils/demoAutoRun";

// Runs cashier, technician and CT reviewer in the background, so the doctor stays on the same patient.
export default function DemoAutoRun({ order, onRunning, onDone }) {
  const [current, setCurrent] = useState(null);
  const [error, setError] = useState("");
  const done = useRef(new Set());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const running = Boolean(current) && !error;
  const run = async () => {
    setError("");
    setCurrent(current || AUTO_RUN_STEPS[0].id);
    onRunning(true);
    try {
      await runDemoMiddleSteps(order, { done: done.current, onStep: (id) => mounted.current && setCurrent(id) });
      onDone();
    } catch (failure) {
      if (!mounted.current) return;
      setError(autoRunError(failure));
      onRunning(false);
    }
  };

  const position = AUTO_RUN_STEPS.findIndex((step) => step.id === current);
  return (
    <div className="border-b border-emerald-500">
      {current && (
        <ol aria-label="Tiến độ các bước giữa" className="space-y-1.5 px-5 pt-3 text-sm">
          {AUTO_RUN_STEPS.map((step, index) => {
            const Icon = index < position ? CheckCircle2 : index === position && running ? Loader2 : Circle;
            return (
              <li key={step.id} className={`flex items-center gap-2 ${index > position ? "text-emerald-100" : "font-semibold"}`}>
                <Icon size={16} aria-hidden="true" className={index === position && running ? "animate-spin" : ""} /> {step.label}
              </li>
            );
          })}
        </ol>
      )}
      {error && <p role="alert" className="mx-5 mt-2 max-w-xs rounded-lg bg-white px-3 py-2 text-sm font-semibold text-rose-700">{error}</p>}
      <button type="button" onClick={run} disabled={running}
        className="flex w-full items-center gap-3 px-5 py-3 text-left transition enabled:hover:bg-emerald-700">
        <Play size={20} aria-hidden="true" className={running ? "hidden" : ""} />
        <span>
          <span className="block text-sm font-bold">{running ? "Đang chạy các bước giữa…" : error ? "Chạy tiếp từ bước lỗi" : "Chạy nhanh đến khi có kết quả CT"}</span>
          {!running && <span className="block text-xs font-medium text-emerald-50">Thu ngân, kỹ thuật viên, bác sĩ đọc CT bằng tài khoản mẫu</span>}
        </span>
      </button>
    </div>
  );
}
