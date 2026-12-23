import React, { useEffect, useState } from "react";
import { Building2, CalendarDays, Clock, CreditCard, Phone } from "lucide-react";
import "./Footer.css";

// Same phone number as the printed papers (Clinic:Phone in the API settings).
const CLINIC = { name: "Phòng khám đa khoa TIUV", phone: "0000 000 000", hours: "07:00 – 16:00, từ Thứ Hai đến Chủ Nhật" };

const formatNow = (date) => {
  const day = new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" }).format(date);
  return `${day} · ${time}`;
};

function TickerCopy({ now, hidden }) {
  const items = [
    [Building2, CLINIC.name],
    [Phone, `Điện thoại: ${CLINIC.phone}`],
    [Clock, `Giờ làm việc: ${CLINIC.hours}`],
    [CalendarDays, <time dateTime={now.toISOString()}>{formatNow(now)}</time>],
    [CreditCard, "Đi khám nhớ mang CCCD và giấy hẹn"],
  ];
  return (
    <ul className="clinic-ticker__copy" aria-hidden={hidden || undefined}>
      {items.map(([Icon, text], index) => <li key={index}><Icon size={15} aria-hidden="true" />{text}</li>)}
    </ul>
  );
}

export default function Footer() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <footer className="clinic-ticker">
      <div className="clinic-ticker__track">
        <TickerCopy now={now} />
        <TickerCopy now={now} hidden />
      </div>
    </footer>
  );
}
