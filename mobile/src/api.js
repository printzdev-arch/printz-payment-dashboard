import axios from "axios";
import * as SecureStore from "expo-secure-store";
import { API_BASE_URL } from "./config";

const ACCESS_KEY = "printz_access_token";
const REFRESH_KEY = "printz_refresh_token";

const http = axios.create({ baseURL: API_BASE_URL, timeout: 30000 });

let accessToken = null;
let onSignedOut = () => {};

export const setSignedOutHandler = (fn) => {
  onSignedOut = fn;
};

async function saveTokens({ accessToken: a, refreshToken: r }) {
  accessToken = a;
  await SecureStore.setItemAsync(ACCESS_KEY, a);
  if (r) await SecureStore.setItemAsync(REFRESH_KEY, r);
}

export async function clearTokens() {
  accessToken = null;
  await SecureStore.deleteItemAsync(ACCESS_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => {});
}

/** Loads the saved sign-in (if any) when the app opens. */
export async function restoreSession() {
  accessToken = await SecureStore.getItemAsync(ACCESS_KEY);
  const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
  return Boolean(accessToken || refresh);
}

http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// Access tokens are short-lived: on a 401, try the refresh token once, then repeat the request
let refreshing = null;
http.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !original._retried && !original.url.includes("/auth/login")) {
      original._retried = true;
      try {
        refreshing = refreshing || refreshAccessToken();
        await refreshing;
        refreshing = null;
        original.headers.Authorization = `Bearer ${accessToken}`;
        return http(original);
      } catch (_) {
        refreshing = null;
        await clearTokens();
        onSignedOut();
      }
    }
    return Promise.reject(error);
  }
);

async function refreshAccessToken() {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  if (!refreshToken) throw new Error("No saved sign-in.");
  const res = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 30000 });
  const data = res.data?.data || {};
  if (!data.accessToken) throw new Error("Could not refresh the sign-in.");
  await saveTokens(data);
}

export const messageOf = (e, fallback) => {
  if (e?.response?.data?.message) return e.response.data.message;
  if (e?.code === "ECONNABORTED" || e?.message === "Network Error") return "Cannot reach the server. Check your internet connection and try again.";
  return e?.message || fallback;
};

export async function login(username, password) {
  const res = await http.post("/auth/login", { username: username.trim(), password });
  const data = res.data?.data || {};
  if (!data.accessToken) throw new Error("Sign-in failed.");
  await saveTokens(data);
}

export async function logout() {
  const refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  try {
    await http.post("/auth/logout", { refreshToken });
  } catch (_) {
    /* signing out on the phone is what matters */
  }
  await clearTokens();
}

export const getToday = async () => (await http.get("/attendance/me/today")).data?.data;
export const punch = async (body) => (await http.post("/attendance/me/punch", body)).data?.data;
