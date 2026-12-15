import { useEffect, useState } from "react";

/**
 * Calls to hub-api's /device routes (server/routes/device.js): the dashboard's
 * TV, volume, brightness and light buttons. Only works where hub-api serves the
 * page; useDeviceAvailable() is false elsewhere (GitHub Pages, vite dev).
 */

export function devicePost(path: string): Promise<Response> {
  return fetch(`/device/${path}`, { method: "POST" }).then((res) => {
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res;
  });
}

export function deviceGet<T>(path: string): Promise<T> {
  return fetch(`/device/${path}`).then((res) => {
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json() as Promise<T>;
  });
}

/** Whether hub-api is serving this page (null while checking). */
export function useHubStatus(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    deviceGet<{ available?: boolean }>("status")
      .then((body) => setAvailable(body?.available === true))
      .catch(() => setAvailable(false));
  }, []);
  return available;
}

export function useDeviceAvailable(): boolean {
  return useHubStatus() === true;
}

/** Shared face for every control-strip button (soft, translucent, faint shadow). */
export function buttonColors(isDarkMode: boolean) {
  return {
    bg: isDarkMode ? "whiteAlpha.200" : "whiteAlpha.800",
    fg: isDarkMode ? "gray.100" : "gray.700",
    pressed: isDarkMode ? "whiteAlpha.400" : "blue.100",
    shadow: "0 1px 2px rgba(0,0,0,0.12)",
  };
}
