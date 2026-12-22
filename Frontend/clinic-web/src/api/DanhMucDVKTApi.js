import { API_ORIGIN } from "./apiBase";
// src/api/DanhMucDVKTApi.js
import axios from "axios";
import { operationsToken } from "./OperationsApi";

const BASE = `${API_ORIGIN}/api/admin/dvkt`;

const api = axios.create({
  baseURL: BASE,
  headers: { "Content-Type": "application/json" },
});
api.interceptors.request.use((config) => {
  const token = operationsToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// NHÓM DVKT
export const apiGetNhomDVKT = () => api.get("/nhom");
export const apiCreateNhomDVKT = (payload) => api.post("/nhom", payload);
export const apiUpdateNhomDVKT = (id, payload) =>
  api.put(`/nhom/${id}`, payload);

// DANH MỤC DVKT
export const apiGetDVKT = () => api.get("");
export const apiCreateDVKT = (payload) => api.post("", payload);
export const apiUpdateDVKT = (id, payload) => api.put(`/${id}`, payload);

// TOGGLE HOẠT ĐỘNG DVKT + NHÓM
export const apiToggleDVKT = (id) => api.patch(`/${id}/toggle`);
export const apiToggleNhomDVKT = (id) => api.patch(`/nhom/${id}/toggle`);

// GIÁ DVKT
export const apiGetGiaDVKT = (idDVKT) => api.get(`/${idDVKT}/gia`);
export const apiCreateGiaDVKT = (payload) => api.post(`/gia`, payload);
export const apiUpdateGiaDVKT = (id, payload) =>
  api.put(`/gia/${id}`, payload);

export default {
  apiGetNhomDVKT,
  apiCreateNhomDVKT,
  apiUpdateNhomDVKT,

  apiGetDVKT,
  apiCreateDVKT,
  apiUpdateDVKT,

  apiGetGiaDVKT,
  apiCreateGiaDVKT,
  apiUpdateGiaDVKT,
  apiToggleDVKT,
  apiToggleNhomDVKT,
};
