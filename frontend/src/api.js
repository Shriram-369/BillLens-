import axios from "axios";
import { createContext, useContext, useEffect, useState } from "react";
export const base =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";
const instance = axios.create({
  baseURL: base,
  withCredentials: true,
  headers: { "X-BillLens": "1" },
  timeout: 180000,
});
let refreshing;
export async function api(
  url,
  data,
  method = data === undefined ? "get" : "post",
  config = {},
) {
  try {
    return (await instance.request({ url, data, method, ...config })).data;
  } catch (e) {
    if (
      e.response?.status === 401 &&
      !config.retried &&
      url != "/auth/refresh"
    ) {
      refreshing ??= instance
        .post("/auth/refresh")
        .finally(() => (refreshing = null));
      try {
        await refreshing;
        return api(url, data, method, { ...config, retried: true });
      } catch {}
    }
    throw Error(
      e.response?.data?.error || "Cannot reach BillLens. Please retry.",
    );
  }
}
export function useLoad(url) {
  const [version, bump] = useState(0),
    [result, set] = useState({});
  useEffect(() => {
    let live = true;
    if (url)
      api(url)
        .then((data) => live && set({ url, data }))
        .catch((e) => live && set({ url, error: e.message }));
    return () => {
      live = false;
    };
  }, [url, version]);
  return {
    ...(result.url === url ? result : {}),
    reload: () => bump((x) => x + 1),
  };
}
export const money = (n) =>
  n == null
    ? "—"
    : "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const AppContext = createContext(null),
  useApp = () => useContext(AppContext);
export const form = (e) => Object.fromEntries(new FormData(e.currentTarget));
export function fileData(file, consent = false) {
  const d = new FormData();
  d.append("file", file);
  d.append("consent", consent);
  return d;
}
export function download(data, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
