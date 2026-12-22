import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import DemoAutoRun from "./DemoAutoRun";
import { DEMO_STEP_EVENT, clearDemoStep, readDemoStep } from "../utils/demoFlow";

const CLOSED = ["sent", "canceled", "cancelled", "da_huy", "huy"];

// Same shortcut as the floating button, tied to the patient's orders instead of the tab's history,
// so it is still there after signing in again or opening the patient in another tab.
export default function DemoContinueCt({ idLanKham, orders }) {
  const [step, setStep] = useState(readDemoStep);
  useEffect(() => {
    const update = () => setStep(readDemoStep());
    window.addEventListener(DEMO_STEP_EVENT, update);
    return () => window.removeEventListener(DEMO_STEP_EVENT, update);
  }, []);

  const waiting = orders.filter((order) => !CLOSED.includes(String(order.trangThai || "").toLowerCase()));
  // The floating button already offers it right after ordering.
  if (!idLanKham || !waiting.length || waiting.some((order) => order.loaiKetQua !== "CT") || step?.id === "order") return null;

  const finish = () => {
    clearDemoStep();
    window.dispatchEvent(new CustomEvent("dvkt-updated", { detail: { showResults: true } }));
    toast.success("Đã có kết quả CT. Bác sĩ đọc kết quả rồi kết luận.");
  };
  return (
    <div className="w-fit overflow-hidden rounded-xl bg-emerald-600 text-white shadow-sm">
      <DemoAutoRun key={idLanKham} onRunning={() => {}} onDone={finish}
        order={{ idLanKham, orders: waiting.map((order) => ({ id: order.id, name: order.tenDvkt })) }} />
    </div>
  );
}
