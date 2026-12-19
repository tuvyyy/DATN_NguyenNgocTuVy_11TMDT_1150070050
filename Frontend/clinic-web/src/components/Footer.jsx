import React from "react";

export default function Footer() {
  return (
    <footer className="w-full bg-[#0077b6] text-white py-2.5 mt-4 border-t border-white/10 shadow-inner overflow-hidden select-none">
      {/* eslint-disable-next-line jsx-a11y/no-distracting-elements */}
      <marquee behavior="scroll" direction="left" scrollamount="5" className="text-xs font-semibold tracking-wide">
        Phòng khám đa khoa TIUV
      </marquee>
    </footer>
  );
}
