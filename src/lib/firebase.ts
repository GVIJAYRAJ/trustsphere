import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/contacts.readonly',
] as const;

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({
  prompt: 'select_account',
});

const workspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}
workspaceProvider.setCustomParameters({
  prompt: 'consent select_account',
});

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function getCachedWorkspaceToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedWorkspaceToken(): void {
  cachedAccessToken = null;
}

export function initFirebaseAuth(
  onUserChange: (user: User | null, accessToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onUserChange(null, null);
      return;
    }
    if (!isSigningIn) {
      onUserChange(user, cachedAccessToken);
    }
  });
}

export function isGoogleVerificationBlockedMessage(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('403') ||
    lower.includes('access_denied') ||
    lower.includes('access blocked') ||
    lower.includes('verification') ||
    lower.includes('testing mode') ||
    lower.includes('approved test')
  );
}

export function isGooglePopupBlockedMessage(message?: string | null): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('popup') ||
    lower.includes('browser blocked') ||
    lower.includes('not supported in this environment') ||
    lower.includes('web storage')
  );
}

function formatGoogleAuthError(error: unknown, isWorkspaceConnect: boolean): Error {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const lower = rawMessage.toLowerCase();

  const isVerificationOrAccessBlocked =
    code === 'auth/admin-restricted-operation' ||
    lower.includes('access_denied') ||
    lower.includes('access blocked') ||
    lower.includes('verification') ||
    lower.includes('developer-approved testers') ||
    lower.includes('403');

  if (isVerificationOrAccessBlocked) {
    if (isWorkspaceConnect) {
      return new Error(
        `Gmail & Contacts authorization was blocked (Error 403: Google OAuth Testing mode). Only developer-approved Test Users on Google Cloud project ${firebaseConfig.projectId} can connect Gmail & Contacts. All other TrustSphere features continue to work normally.`
      );
    }
    return new Error(
      `Google Sign-In is currently restricted in Testing mode (Error 403: access_denied) to developer-approved test accounts on ${firebaseConfig.projectId}. Please use Email / Phone Login or Create New Account below — it works immediately on all mobiles and laptops and syncs with Google users.`
    );
  }

  if (code === 'auth/unauthorized-domain') {
    return new Error(
      'This domain is not yet authorized in Firebase Authentication. Please sign in or create an account using Email / Phone below, which works on every device and domain.'
    );
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    code === 'auth/web-storage-unsupported'
  ) {
    return new Error(
      'Your mobile or desktop browser blocked the Google sign-in popup. Please allow popups for this site or sign in with Email / Phone below.'
    );
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    if (isWorkspaceConnect) {
      return new Error(
        'Gmail & Contacts popup was closed or blocked before completion. If Google showed Error 403 (Testing mode), only approved Test Users can connect Gmail. Other TrustSphere features work normally.'
      );
    }
    return new Error(
      `Google sign-in was cancelled or blocked by Google (Error 403: Testing mode). If your email is not an approved Test User on ${firebaseConfig.projectId}, please use Email / Phone Login or Create New Account below.`
    );
  }

  return error instanceof Error ? error : new Error('Google authentication failed.');
}

/**
 * Standard Google Sign-In (basic profile & email only — no Gmail/Contacts scopes).
 */
export async function signInWithGoogle(): Promise<{ user: User }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, basicGoogleProvider);
    return { user: result.user };
  } catch (error) {
    throw formatGoogleAuthError(error, false);
  } finally {
    isSigningIn = false;
  }
}

/**
 * Explicit opt-in connection for Gmail & Google Contacts Workspace scopes.
 */
export async function connectGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google did not return a Gmail & Contacts access token. Please ensure Gmail & Contacts permissions are granted on the consent screen.'
      );
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    throw formatGoogleAuthError(error, true);
  } finally {
    isSigningIn = false;
  }
}

export async function signOutSafeCircle(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firebase connection offline. Please check your configuration.');
      return false;
    }
    return true;
  }
}
