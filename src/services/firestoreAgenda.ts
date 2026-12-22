import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { Appointment, AppointmentStatus } from '../types/agenda';

const TRIAL_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface UserTrialProfile {
  trialStartedAt: Date;
  trialEndsAt: Date;
  trialRemainingDays: number;
  trialActive: boolean;
}

function sanitizeId(id: string): string {
  const cleaned = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return (cleaned || `a${Date.now().toString(36)}`).slice(0, 128);
}

function normalizeStatus(status: string): AppointmentStatus {
  if (
    status === 'pendente' ||
    status === 'agendado' ||
    status === 'concluido' ||
    status === 'cancelado'
  ) {
    return status;
  }
  return 'pendente';
}

export async function ensureUserProfile(user: User): Promise<UserTrialProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        uid: user.uid,
        email: (user.email || 'usuario@agendatecnica.app').slice(0, 200),
        displayName: (user.displayName || '').slice(0, 120),
        planStatus: 'trial',
        preferredMethod: 'none',
        autoRenew: false,
        monthlyPriceBrl: 9.8,
        trialStartedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }

    try {
      snap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  }

  const data = snap.data() as { trialStartedAt?: Timestamp } | undefined;
  const startedDate = data?.trialStartedAt?.toDate?.() ?? new Date();
  const endsDate = new Date(startedDate.getTime() + TRIAL_DURATION_MS);
  const remainingMs = endsDate.getTime() - Date.now();
  const remainingDays = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  return {
    trialStartedAt: startedDate,
    trialEndsAt: endsDate,
    trialRemainingDays: remainingDays,
    trialActive: remainingMs > 0,
  };
}

export function subscribeUserAppointments(
  uid: string,
  onData: (items: Appointment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colPath = `users/${uid}/appts`;
  const q = query(
    collection(db, 'users', uid, 'appts'),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const next: Appointment[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        next.push({
          id: String(d.id || docSnap.id),
          nome: String(d.nome || ''),
          tel: String(d.tel || ''),
          srv: String(d.srv || 'Outro'),
          end: String(d.end || ''),
          data: String(d.data || ''),
          hora: String(d.hora || ''),
          status: normalizeStatus(String(d.status || 'pendente')),
          obs: String(d.obs || ''),
        });
      });
      onData(next);
    },
    (error) => {
      if (onError) {
        onError(error);
      }
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveAppointmentToCloud(
  uid: string,
  item: Appointment,
  isExisting: boolean
): Promise<void> {
  const safeId = sanitizeId(item.id);
  const docPath = `users/${uid}/appts/${safeId}`;
  const docRef = doc(db, 'users', uid, 'appts', safeId);

  const sanitizedFields = {
    nome: (item.nome || 'Cliente').trim().slice(0, 160) || 'Cliente',
    tel: (item.tel || '').trim().slice(0, 40),
    srv: (item.srv || 'Outro').trim().slice(0, 60),
    end: (item.end || '').trim().slice(0, 240),
    data: (item.data || '').trim().slice(0, 20),
    hora: (item.hora || '').trim().slice(0, 10),
    status: normalizeStatus(item.status),
    obs: (item.obs || '').trim().slice(0, 2000),
  };

  if (isExisting) {
    try {
      await updateDoc(docRef, {
        ...sanitizedFields,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      // Fallback to create if doc wasn't on Firestore yet (e.g. migrated from localStorage)
      const msg = error instanceof Error ? error.message : '';
      if (!msg.includes('No document to update')) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      }
    }
  }

  try {
    await setDoc(docRef, {
      id: safeId,
      ownerId: uid,
      ...sanitizedFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteAppointmentFromCloud(uid: string, id: string): Promise<void> {
  const safeId = sanitizeId(id);
  const docPath = `users/${uid}/appts/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'appts', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
