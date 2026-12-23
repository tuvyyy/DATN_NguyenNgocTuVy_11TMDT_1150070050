import React, { useEffect, useState } from "react";

const formatNow = (date) => new Intl.DateTimeFormat("vi-VN", {
  weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
}).format(date);

export default function Footer() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <footer className="flex w-full items-center justify-between gap-6 whitespace-nowrap bg-[#0077b6] px-6 py-2 text-xs text-white">
      <p className="truncate">
        <b className="text-sm">Phòng khám đa khoa TIUV</b>
        <span className="ml-3 hidden sm:inline">Hệ thống quản lý khám chữa bệnh</span>
      </p>
      <p className="hidden lg:block">Tiếp đón, khám bệnh, cận lâm sàng, thu ngân và báo cáo</p>
      <p className="shrink-0">
        <time dateTime={now.toISOString()}>{formatNow(now)}</time>
        <span className="ml-3 hidden md:inline">© {now.getFullYear()} TIUV</span>
      </p>
    </footer>
  );
}
