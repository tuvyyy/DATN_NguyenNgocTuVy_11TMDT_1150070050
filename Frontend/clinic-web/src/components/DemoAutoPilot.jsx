import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { MousePointer2 } from "lucide-react";
import { toast } from "react-toastify";
import Swal from "sweetalert2";
import { autoRunError } from "../utils/demoAutoRun";
import { clearDemoStep, rememberDemoVisit } from "../utils/demoFlow";
import { DemoStopped, createDemoStage } from "../utils/demoStage";
import { PILOT_EVENT, PILOT_STEPS, playPilot, preparePilot } from "../utils/demoPilot";
import "./DemoAutoPilot.css";

const IDLE = { steps: PILOT_STEPS, step: null, text: "", cover: null, ring: null, cursor: null, pressed: false, captionBelow: false };
const readUser = () => {
  try { return JSON.parse(localStorage.getItem("userInfo")); } catch { return null; }
};

// The button that continues the run sits in the patient's CLS tab, which exists once the doctor's screen has loaded.
const openResultsTab = (tries = 40) => {
  const tab = document.querySelector('[data-demo="exam-tab-dvkt"]');
  if (tab) tab.click();
  else if (tries > 0) setTimeout(() => openResultsTab(tries - 1), 150);
};

// Shows the middle roles working on their own screens: signs in, moves a drawn cursor and clicks the real buttons.
// Esc stops it. Either way the doctor who started it gets their session and patient back.
export default function DemoAutoPilot({ onUserChange }) {
  const navigate = useNavigate();
  const [view, setView] = useState(null);
  const [host, setHost] = useState(null);
  const running = useRef(null);
  const latest = useRef({});
  latest.current = { navigate, onUserChange };

  const storeAccount = useCallback((user) => {
    localStorage.setItem("userInfo", JSON.stringify(user));
    localStorage.setItem("access_token", user.accessToken);
    window.dispatchEvent(new Event("userInfoUpdated"));
  }, []);

  const play = useCallback(async (order) => {
    const doctor = readUser();
    if (running.current || !doctor?.accessToken) return;
    const controller = new AbortController();
    running.current = controller;
    const paint = (change) => setView((old) => ({ ...(old || IDLE), ...change }));
    const signInAs = (user, path) => {
      storeAccount(user);
      latest.current.onUserChange(user);
      latest.current.navigate(path);
    };
    // Reloading or closing the tab half way must not leave the doctor signed in as another role.
    const giveBack = () => storeAccount(doctor);
    window.addEventListener("pagehide", giveBack);
    document.documentElement.classList.add("demo-pilot-running");
    paint({ ...IDLE, text: "Đang chuẩn bị…" });

    let failure = null;
    let sent = false;
    try {
      const plan = await preparePilot(order);
      if (controller.signal.aborted) throw new DemoStopped();
      const idPhong = Number(localStorage.getItem(`bacsi_phong_${doctor.userId}`)) || undefined;
      rememberDemoVisit({ idLanKham: order.idLanKham, idPhong });
      const stage = createDemoStage({ signal: controller.signal, paint, total: plan.total, weight: plan.weight });
      paint({ steps: plan.steps || PILOT_STEPS });
      await playPilot(plan, {
        stage, doctor,
        mark: (step) => paint({ step: step.id, text: step.title }),
        enter: async (step, user, path) => {
          sent = step.id === "return";
          paint({ step: step.id, text: step.title });
          stage.cover({ role: step.role, patient: plan.patient });
          signInAs(user, path);
          await stage.sleep(80);
        },
      });
    } catch (error) {
      failure = error;
    }

    window.removeEventListener("pagehide", giveBack);
    if (failure) {
      // Let the click already sent finish before leaving its screen.
      await new Promise((resolve) => setTimeout(resolve, 300));
      Swal.close();
      if (readUser()?.accessToken !== doctor.accessToken) {
        signInAs(doctor, "/bac-si");
        openResultsTab();
      }
      if (failure instanceof DemoStopped) toast.info(sent ? "Đã dừng. Kết quả đã có trong tab CLS, bác sĩ xem và xác nhận đã đọc." : "Đã dừng. Bấm lại để chạy tiếp từ bước đang dở.");
      else toast.error(`${autoRunError(failure)} ${sent ? "Kết quả đã có trong tab CLS." : 'Bấm "Chạy nhanh" để làm nốt phần còn lại.'}`);
    } else {
      clearDemoStep();
      window.dispatchEvent(new CustomEvent("dvkt-updated", { detail: { showResults: true } }));
      toast.success("Bác sĩ đã đọc kết quả. Giờ kết luận và kê đơn.");
    }
    document.documentElement.classList.remove("demo-pilot-running");
    running.current = null;
    setView(null);
  }, [storeAccount]);

  useEffect(() => {
    const start = (event) => play(event.detail);
    window.addEventListener(PILOT_EVENT, start);
    return () => window.removeEventListener(PILOT_EVENT, start);
  }, [play]);

  // Outside <body>, so nothing on the page can cover the cursor and the caption.
  useEffect(() => {
    const element = document.createElement("div");
    element.style.fontFamily = window.getComputedStyle(document.body).fontFamily;
    document.documentElement.appendChild(element);
    setHost(element);
    return () => element.remove();
  }, []);

  const active = Boolean(view);
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || /^F\d+$/.test(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape") running.current?.abort();
    };
    // Scrolling by hand would move the page away from the frame and the cursor.
    const onWheel = (event) => event.preventDefault();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", onWheel);
    };
  }, [active]);

  if (!view || !host) return null;
  const { steps, step, text, cover, ring, cursor, pressed, captionBelow } = view;
  const position = steps.findIndex((item) => item.id === step);
  const moving = (ms) => ({ transitionDuration: `${Math.round(ms)}ms` });

  return createPortal(
    <div className="demo-pilot" role="region" aria-label="Đang chạy tự động">
      {ring && (
        <div key={ring.id} className="demo-pilot-ring" aria-hidden="true"
          style={{ left: ring.left - 5, top: ring.top - 5, width: ring.width + 10, height: ring.height + 10, animationDelay: `${Math.round(ring.ms * 0.85)}ms` }} />
      )}
      {cover && (
        <div className="demo-pilot-cover">
          <div key={step} className="demo-pilot-role"><span>Chuyển vai</span><strong>{cover.role}</strong>{cover.patient && <span>{cover.patient}</span>}</div>
        </div>
      )}
      {cursor && !cover && (
        <div className="demo-pilot-cursor" aria-hidden="true" style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)`, ...moving(cursor.ms) }}>
          {pressed && <span className="demo-pilot-click" />}
          <MousePointer2 size={46} fill="#f97316" color="#ffffff" strokeWidth={1.6} className={pressed ? "is-pressed" : ""} />
        </div>
      )}
      <div className={`demo-pilot-caption${captionBelow ? " is-below" : ""}`}>
        <div className="demo-pilot-steps" aria-hidden="true">
          {steps.map((item, index) => <i key={item.id} className={index <= position ? "is-on" : ""} />)}
        </div>
        <p className="demo-pilot-title">{position >= 0 ? `Bước ${position + 1}/${steps.length} · ${steps[position].title}` : "Chạy tự động"}</p>
        <p className="demo-pilot-text" aria-live="polite">{text}</p>
        <button type="button" onClick={() => running.current?.abort()}>Dừng (Esc)</button>
      </div>
    </div>,
    host,
  );
}
