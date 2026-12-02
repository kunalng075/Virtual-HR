const TOKEN_KEY = "virtualhr_token";
const RAW_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const API_BASE = `${RAW_BASE}/api`;

const PUBLIC_AUTH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/forgot-password",
  "/auth/reset-password",
]);

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export function getWsUrl(token) {
  if (RAW_BASE) {
    const wsBase = RAW_BASE.replace(/^http/i, "ws");
    return `${wsBase}/api/ws?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/ws?token=${encodeURIComponent(token)}`;
}

function formatApiError(data, status) {
  if (data && Array.isArray(data.detail)) {
    return data.detail
      .map((item) => {
        const msg = item.msg || "Invalid input.";
        return msg.replace(/^Value error,\s*/i, "");
      })
      .join(" ");
  }
  if (data && typeof data.detail === "string") {
    return data.detail;
  }
  if (status === 401) {
    return "Your session has expired. Sign in again to continue.";
  }
  if (status === 403) {
    return "You do not have permission to perform that action.";
  }
  if (status === 429) {
    return "Too many attempts. Wait a moment or request a fresh verification code.";
  }
  return "Unable to reach the server right now. Check your connection and try again.";
}

let onUnauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export async function apiRequest(path, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error("Network connection failed. Verify the server is running and try again.");
  }

  if (response.status === 204) {
    return null;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    if (response.status === 401 && !PUBLIC_AUTH_PATHS.has(path) && onUnauthorizedHandler) {
      onUnauthorizedHandler();
    }
    throw new Error(formatApiError(data, response.status));
  }

  return data;
}
