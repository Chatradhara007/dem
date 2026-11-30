import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from "firebase/app-check";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getAI, GoogleAIBackend, type AI } from "firebase/ai";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const app: FirebaseApp = initializeApp(firebaseConfig);

if (import.meta.env.DEV) {
  const globalSelf = self as unknown as {
    FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean;
  };
  globalSelf.FIREBASE_APPCHECK_DEBUG_TOKEN =
    import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
}

export const appCheck: AppCheck = initializeAppCheck(app, {
  // The site key Role 1 created is reCAPTCHA v3 (not Enterprise), so use the v3 provider.
  provider: new ReCaptchaV3Provider(import.meta.env.VITE_RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

export const auth: Auth = getAuth(app);
// Read-only Firestore for shared circle sync (all writes route through FastAPI)
export const db: Firestore = getFirestore(app);
export const ai: AI = getAI(app, { backend: new GoogleAIBackend() });