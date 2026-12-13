import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import type { DatasetMeta, ReminderItem } from '../types/api';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Google Auth Provider with least-privilege Gmail send scope
const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/gmail.send');
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedGmailAccessToken: string | null = null;
let isSigningIn = false;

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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Mandatory startup connectivity check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeToAuth(
  onChange: (user: User | null, hasGmailToken: boolean) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user && !isSigningIn) {
      cachedGmailAccessToken = null;
    }
    onChange(user, Boolean(cachedGmailAccessToken));
  });
}

export async function signInWithGoogle(): Promise<{
  user: User;
  gmailAccessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedGmailAccessToken = credential?.accessToken ?? null;
    return {
      user: result.user,
      gmailAccessToken: cachedGmailAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutUser(): Promise<void> {
  cachedGmailAccessToken = null;
  await signOut(auth);
}

export function getCachedGmailToken(): string | null {
  return cachedGmailAccessToken;
}

export async function getFirebaseIdToken(): Promise<string | null> {
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'record';
}

/**
 * Persists user workspace profile to Firestore (`users/{uid}`) strictly adhering
 * to `firebase-blueprint.json` schemas and `firestore.rules`.
 */
export async function syncWorkspaceProfileToFirestore(user: User, activeDatasetId?: string) {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const basePayload: Record<string, unknown> = {
      uid,
      email: (user.email || 'user@example.com').slice(0, 254),
      displayName: (user.displayName || user.email || 'Finance Lead').slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (activeDatasetId) {
      basePayload.activeDatasetId = sanitizeId(activeDatasetId);
    }
    await setDoc(ref, basePayload, { merge: false }).catch(async () => {
      const patch: Record<string, unknown> = {
        displayName: (user.displayName || user.email || 'Finance Lead').slice(0, 120),
        updatedAt: serverTimestamp(),
      };
      if (activeDatasetId) patch.activeDatasetId = sanitizeId(activeDatasetId);
      await updateDoc(ref, patch);
    });
  } catch (error) {
    // Log structured Firestore error without crashing main UX on benign first-sync race
    try {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    } catch {
      // Structured error already logged
    }
  }
}

export async function syncDatasetMetaToFirestore(user: User, meta: DatasetMeta) {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const dsId = sanitizeId(meta.datasetId);
  const dsPath = `users/${uid}/datasets/${dsId}`;
  const bestEval = meta.evaluations.find((e) => e.isBest) ?? meta.evaluations[0];

  try {
    await syncWorkspaceProfileToFirestore(user, dsId);
    await setDoc(doc(db, 'users', uid, 'datasets', dsId), {
      datasetId: dsId,
      ownerId: uid,
      fileName: meta.fileName.slice(0, 200),
      cleanedRowCount: Math.trunc(meta.summary.cleanedRowCount),
      openInvoiceCount: Math.trunc(meta.summary.openInvoiceCount),
      bestModelName: meta.bestModelName.slice(0, 80),
      bestRocAuc: Number((bestEval?.rocAuc ?? 0).toFixed(4)),
      referenceDate: meta.referenceDate.slice(0, 20),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, dsPath);
    } catch {
      // Structured error logged
    }
  }
}

export async function syncReminderToFirestore(user: User, reminder: ReminderItem) {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const remId = sanitizeId(reminder.id);
  const remPath = `users/${uid}/reminders/${remId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'reminders', remId), {
      reminderId: remId,
      ownerId: uid,
      datasetId: sanitizeId(reminder.datasetId),
      invoiceId: reminder.invoiceId.slice(0, 80),
      customerId: reminder.customerId.slice(0, 80),
      customerName: reminder.customerName.slice(0, 160),
      recipientEmail: reminder.recipientEmail.slice(0, 254),
      amount: Number(reminder.amount),
      currency: reminder.currency,
      riskCategory: reminder.riskCategory,
      riskScore: Number(reminder.riskScore),
      dueDate: reminder.dueDate.slice(0, 20),
      scheduledDate: reminder.scheduledDate.slice(0, 20),
      status: reminder.status,
      subject: reminder.subject.slice(0, 240),
      body: reminder.body.slice(0, 4000),
      ...(reminder.sentVia ? { sentVia: reminder.sentVia.slice(0, 40) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, remPath);
    } catch {
      // Structured error logged
    }
  }
}
