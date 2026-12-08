import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AuthUserProfile } from '../types';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
] as const;

let app: FirebaseApp;
if (getApps().length === 0) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApps()[0];
}

export const auth: Auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory access token cache (never stored in localStorage or sessionStorage)
let isSigningIn = false;
let cachedGoogleAccessToken: string | null = null;
let cachedConnectedEmail: string | null = null;

function mapUser(user: User): AuthUserProfile {
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Workspace User',
    photoURL: user.photoURL,
  };
}

export function initAuth(
  onUpdate: (state: {
    user: AuthUserProfile | null;
    googleConnected: boolean;
  }) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (!isSigningIn && cachedConnectedEmail && cachedConnectedEmail !== user.email) {
        cachedGoogleAccessToken = null;
        cachedConnectedEmail = null;
      }
      onUpdate({
        user: mapUser(user),
        googleConnected: Boolean(cachedGoogleAccessToken),
      });
    } else {
      cachedGoogleAccessToken = null;
      cachedConnectedEmail = null;
      onUpdate({ user: null, googleConnected: false });
    }
  });
}

export async function googleSignIn(): Promise<{
  user: AuthUserProfile;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    cachedGoogleAccessToken = accessToken || null;
    cachedConnectedEmail = result.user.email || null;
    return {
      user: mapUser(result.user),
      accessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export function disconnectGooglePlugins(): void {
  cachedGoogleAccessToken = null;
  cachedConnectedEmail = null;
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export async function getFirebaseIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function logout(): Promise<void> {
  cachedGoogleAccessToken = null;
  cachedConnectedEmail = null;
  await auth.signOut();
}
