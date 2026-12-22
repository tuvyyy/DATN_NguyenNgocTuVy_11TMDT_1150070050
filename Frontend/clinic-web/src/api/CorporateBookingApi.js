import { API_ORIGINS } from "./apiBase";
import axios from "axios";

const API_BASES = API_ORIGINS;

const getToken = () => {
  try {
    const raw = localStorage.getItem("userInfo") || sessionStorage.getItem("userInfo");
    if (raw) {
      const parsed = JSON.parse(raw);
      const token = parsed?.accessToken || parsed?.token || parsed?.jwt || parsed?.access_token;
      if (token) return token;
    }
  } catch {
    // ignore
  }
  return localStorage.getItem("access_token") || sessionStorage.getItem("access_token") || "";
};

async function request(method, path, options = {}) {
  const token = getToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let lastError = null;

  for (const base of API_BASES) {
    try {
      const res = await axios({
        method,
        url: `${base}/api/corporate-booking${path}`,
        headers,
        params: options.params,
        data: options.data,
        validateStatus: () => true,
      });
      return { status: res.status, data: res.data };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Không kết nối được tới máy chủ.");
}

export const listCorporatePackages = () => request("get", "/packages");
export const createCorporatePackage = (data) => request("post", "/packages", { data });
export const deleteCorporatePackage = (id) => request("delete", `/packages/${id}`);

export const listCorporateGroups = () => request("get", "/groups");
export const createCorporateGroup = (data) => request("post", "/groups", { data });
export const getCorporateGroupDetail = (id) => request("get", `/groups/${id}`);
export const importCorporateEmployees = (id, employees) =>
  request("post", `/groups/${id}/import`, { data: { employees } });

export const quickCheckInCorporate = (id, payload) =>
  request("post", `/groups/${id}/quick-checkin`, { data: payload });

export const getCorporateBilling = (id) => request("get", `/groups/${id}/billing`);
export const settleCorporateBilling = (id, payload) =>
  request("post", `/groups/${id}/settle`, { data: payload });
