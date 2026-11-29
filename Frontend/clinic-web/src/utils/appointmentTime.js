export const appointmentDateKey = (date = new Date()) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

export const formatAppointmentDate = (date) => date?.split("-").reverse().join("/") || "";

export const formatAppointmentTime = (appointment) =>
  [appointment.gioBatDau?.slice(0, 5), appointment.gioKetThuc?.slice(0, 5)].filter(Boolean).join(" – ");
