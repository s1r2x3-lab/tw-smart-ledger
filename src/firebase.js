import { initializeApp } from 'firebase/app';
import {
  initializeAuth,
  browserLocalPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import { initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// 使用 experimentalAutoDetectLongPolling 避免 iPhone Safari 行動網路下 WebChannel 連線卡死
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  firebaseConfig.firestoreDatabaseId
);

// 明確使用 browserLocalPersistence 避開 iOS Safari / WebKit IndexedDB Auth 死鎖
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, inMemoryPersistence],
  popupRedirectResolver: browserPopupRedirectResolver
});

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    }
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneSignInUrl() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
  }
  return standaloneUrl.toString();
}

export function isEmbeddedIframe() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isIosStandalonePwa() {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const standalone =
    window.navigator.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)')?.matches === true;
  return isIos && standalone;
}

export function isInAppWebView() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/\bLine\/|FBAN|FBAV|Instagram|MicroMessenger|WeChat|Twitter|Snapchat|Antigravity/i.test(ua)) {
    return true;
  }
  // iOS App 內建 WKWebView 會有 iPhone/iPad + AppleWebKit，但沒有 Safari/（也非 Chrome/Firefox/Edge）
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isKnownMobileBrowser = /Safari\/|CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  if (isIos && /AppleWebKit/i.test(ua) && !isKnownMobileBrowser && !isIosStandalonePwa()) {
    return true;
  }
  return false;
}

export async function signInWithGoogle() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
  return cred.user;
}

export async function signOutUser() {
  await signOut(auth);
}
