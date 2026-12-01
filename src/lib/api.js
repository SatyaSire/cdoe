import axios from "axios";
import { localDemoAdapter, localDemoEnabled } from "@/lib/localDemoApi";

const API = `${import.meta.env.VITE_BACKEND_URL || ""}/api`;
const TOKEN_KEY = "cdoe_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) =>
  t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((cfg) => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  if (localDemoEnabled) cfg.adapter = localDemoAdapter;
  return cfg;
});

// Global 401 handling: an expired/revoked session on a protected call sends the
// user to the Session Expired screen. Auth endpoints handle their own errors.
api.interceptors.response.use(
  (r) => r,
  (err) => {
    const url = err?.config?.url || "";
    const status = err?.response?.status;
    const isAuthCall = url.includes("/auth/login") || url.includes("/auth/demo-login") ||
      url.includes("/auth/me") || url.includes("/auth/register") ||
      url.includes("/auth/forgot") || url.includes("/auth/reset");
    if (status === 401 && !isAuthCall) {
      setToken(null);
      if (!window.location.pathname.startsWith("/session-expired")) {
        window.location.assign("/session-expired");
      }
    }
    return Promise.reject(err);
  }
);

export const errText = (err, fallback = "Something went wrong. Please try again.") => {
  const d = err?.response?.data?.detail;
  if (typeof d === "string") return d;
  if (d?.message) return d.message;
  return fallback;
};

export { API };
