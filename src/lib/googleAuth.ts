import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfigJson from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive',
] as const;

const env = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

const firebaseConfig = {
  ...firebaseConfigJson,
  apiKey: env.VITE_FIREBASE_API_KEY || firebaseConfigJson.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfigJson.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseConfigJson.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfigJson.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfigJson.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseConfigJson.appId,
};

export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
const auth = firebaseAuth;

// Keep signed-in users (including Primary Admin) logged in automatically across reloads/visits
void setPersistence(auth, browserLocalPersistence).catch(() => {});

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
  }
});

export interface GoogleWorkspaceSession {
  user: User;
  accessToken: string;
}

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}

export function getCachedGoogleAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export function subscribeGoogleAuthState(
  listener: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, listener);
}

/**
 * Lightweight Google Sign-In for portal role verification (Vista Usuario / Administrador)
 * without requesting Google Sheets / Drive write scopes.
 */
export async function signInWithGoogleAccount(
  loginHint?: string | null,
  forceSelectAccount = false
): Promise<User> {
  await setPersistence(auth, browserLocalPersistence).catch(() => {});
  const provider = new GoogleAuthProvider();
  const params: Record<string, string> = {};
  if (forceSelectAccount) {
    params.prompt = 'select_account';
  }
  if (loginHint && loginHint.trim()) {
    params.login_hint = loginHint.trim().toLowerCase();
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signInWithGoogleWorkspace(): Promise<GoogleWorkspaceSession> {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'select_account',
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;

  if (!accessToken) {
    throw new Error(
      'Google no devolvió un token de acceso para Sheets/Drive. Vuelva a intentarlo y acepte los permisos solicitados.'
    );
  }

  cachedAccessToken = accessToken;
  // Standard Google OAuth access token lifetime is 3600s; refresh slightly before expiry
  cachedTokenExpiresAt = Date.now() + 55 * 60 * 1000;

  return {
    user: result.user,
    accessToken,
  };
}

export async function signOutGoogleWorkspace(): Promise<void> {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  await signOut(auth);
}
