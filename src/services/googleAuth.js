/**
 * Client-side Google Identity Services (GSI) OAuth 2.0 Token Manager
 * 僅使用記憶體暫存 access token（絕不寫入 localStorage / sessionStorage / IndexedDB），
 * 並以最小權限 gmail.readonly 唯讀存取銀行與 LINE Pay 消費通知信。
 */

export const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];

const DEFAULT_EXPIRY_S = 3599;
const EXPIRY_BUFFER_S = 300;
const AUTH_TIMEOUT_MS = 60_000;

let tokenClient = null;
let inFlightRequest = null;
let authInitialized = false;
// In-memory only: NEVER localStorage, sessionStorage, or IndexedDB.
let cachedAccessToken = null;
let tokenExpiryTime = null;
let pendingResolve = null;
let pendingReject = null;

export function resolveGoogleClientId() {
  const raw =
    import.meta.env?.VITE_GOOGLE_CLIENT_ID ||
    (typeof process !== 'undefined' ? process.env?.GOOGLE_CLIENT_ID : '') ||
    '';
  return String(raw).trim();
}

export function isGoogleClientIdConfigured() {
  const id = resolveGoogleClientId();
  return Boolean(
    id &&
      !id.includes('YOUR_CLIENT_ID') &&
      id.endsWith('.apps.googleusercontent.com')
  );
}

export function setAccessToken(token, expiresInSeconds = DEFAULT_EXPIRY_S) {
  if (!token) return;
  cachedAccessToken = token;
  tokenExpiryTime = Date.now() + (expiresInSeconds - EXPIRY_BUFFER_S) * 1000;
}

export function initGoogleAuth(clientId = resolveGoogleClientId()) {
  if (authInitialized || typeof window === 'undefined' || !window.google?.accounts?.oauth2) {
    return;
  }
  if (!clientId || clientId.includes('YOUR_CLIENT_ID')) {
    console.warn('VITE_GOOGLE_CLIENT_ID is not configured yet.');
    return;
  }

  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: SCOPES.join(' '),
    callback: (res) => {
      const resolve = pendingResolve;
      const reject = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      if (res.error) {
        reject?.(new Error(res.error_description || res.error));
        return;
      }
      if (!res.access_token) {
        reject?.(new Error('No access_token returned by GSI.'));
        return;
      }
      if (!resolve) return;
      setAccessToken(res.access_token, Number(res.expires_in) || DEFAULT_EXPIRY_S);
      resolve(res.access_token);
    },
    error_callback: (err) => {
      const reject = pendingReject;
      pendingResolve = null;
      pendingReject = null;
      reject?.(new Error(err?.message || err?.type || 'popup_closed_or_blocked'));
    }
  });
  authInitialized = true;
}

export function hasValidAccessToken() {
  return Boolean(cachedAccessToken && tokenExpiryTime && Date.now() < tokenExpiryTime);
}

export function clearAccessToken() {
  cachedAccessToken = null;
  tokenExpiryTime = null;
  const reject = pendingReject;
  pendingResolve = null;
  pendingReject = null;
  inFlightRequest = null;
  reject?.(new Error('Authentication cleared'));
}

export function revokeAccessToken() {
  const token = cachedAccessToken;
  clearAccessToken();
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
}

export async function getAccessToken(options = { interactive: true }) {
  if (hasValidAccessToken() && cachedAccessToken) {
    return cachedAccessToken;
  }
  if (!options?.interactive) {
    throw new Error('Not authenticated');
  }
  if (!isGoogleClientIdConfigured()) {
    throw new Error('CLIENT_ID_NOT_CONFIGURED');
  }
  if (!authInitialized) {
    initGoogleAuth();
  }
  if (!tokenClient) {
    throw new Error('Google 授權元件尚未載入完成，請稍候一秒再點一次，或重新整理頁面。');
  }
  if (inFlightRequest) {
    return inFlightRequest;
  }

  const client = tokenClient;
  inFlightRequest = new Promise((resolve, reject) => {
    const tid = window.setTimeout(() => {
      if (!pendingReject) return;
      pendingResolve = null;
      pendingReject = null;
      inFlightRequest = null;
      reject(new Error('timeout: Google 授權視窗逾時，請再試一次。'));
    }, AUTH_TIMEOUT_MS);

    pendingResolve = (t) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      resolve(t);
    };
    pendingReject = (e) => {
      window.clearTimeout(tid);
      inFlightRequest = null;
      reject(e);
    };

    try {
      client.requestAccessToken(
        options?.prompt !== undefined ? { prompt: options.prompt } : {}
      );
    } catch (err) {
      window.clearTimeout(tid);
      pendingResolve = null;
      pendingReject = null;
      inFlightRequest = null;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });

  return inFlightRequest;
}

export async function fetchWorkspaceApi(
  url,
  init = {},
  options = { interactive: true }
) {
  const token = await getAccessToken({ interactive: options?.interactive ?? true });
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearAccessToken();
    throw new Error('401 Unauthorized: Google Gmail 授權已過期，請重新點擊授權。');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Google Workspace API Error (${res.status}): ${detail || res.statusText}`);
  }
  return res.status === 204 ? undefined : res.json();
}
