import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Loader2, MousePointer2, Play } from "lucide-react";
import { AUTO_RUN_STEPS, autoRunError, needsCtReview, runDemoMiddleSteps } from "../utils/demoAutoRun";
import { pilotSeconds, startDemoPilot } from "../utils/demoPilot";

// Two ways through cashier, technician and, for CT, the CT reviewer: watch it happen on their screens, or run it in the background.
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

  const withCt = needsCtReview(order.orders);
  const steps = AUTO_RUN_STEPS.filter((step) => withCt || step.id !== "review");
  const position = steps.findIndex((step) => step.id === current);
  return (
    <div className="border-b border-emerald-500">
      {current && (
        <ol aria-label="Tiến độ các bước giữa" className="space-y-1.5 px-5 pt-3 text-sm">
          {steps.map((step, index) => {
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
      {!current && (
        <button type="button" onClick={() => startDemoPilot(order)}
          className="flex w-full items-center gap-3 border-b border-emerald-500 bg-orange-500 px-5 py-3 text-left transition hover:bg-orange-600">
          <MousePointer2 size={20} aria-hidden="true" />
          <span>
            <span className="block text-sm font-bold">Xem chạy tự động ({pilotSeconds(order.orders)} giây)</span>
            <span className="block text-xs font-medium text-orange-50">Con trỏ tự bấm qua từng màn hình, Esc để dừng</span>
          </span>
        </button>
      )}
      <button type="button" onClick={run} disabled={running}
        className="flex w-full items-center gap-3 px-5 py-3 text-left transition enabled:hover:bg-emerald-700">
        <Play size={20} aria-hidden="true" className={running ? "hidden" : ""} />
        <span>
          <span className="block text-sm font-bold">{running ? "Đang chạy các bước giữa…" : error ? "Chạy tiếp từ bước lỗi" : "Chạy nhanh đến khi có kết quả"}</span>
          {!running && <span className="block text-xs font-medium text-emerald-50">{withCt ? "Thu ngân, kỹ thuật viên, bác sĩ đọc CT" : "Thu ngân, kỹ thuật viên"} bằng tài khoản mẫu</span>}
        </span>
      </button>
    </div>
  );
}
