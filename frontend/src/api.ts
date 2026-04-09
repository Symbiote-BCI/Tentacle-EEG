const BACKEND = `${window.location.protocol}//${window.location.host}`;
const WS_BACKEND = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`;

export const apiUrl  = (path: string) => `${BACKEND}${path}`;
export const wsUrl   = (path: string) => `${WS_BACKEND}${path}`;

export async function apiFetch(path: string, options?: RequestInit): Promise<Response> {
  return fetch(apiUrl(path), options);
}
