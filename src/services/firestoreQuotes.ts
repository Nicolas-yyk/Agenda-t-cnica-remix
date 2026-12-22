import {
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
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  EMPTY_COMPANY_PROFILE,
  type CompanyProfile,
  type Quote,
  type QuoteClient,
  type QuoteItem,
  type QuoteStatus,
} from '../types/quotes';

function sanitizeId(id: string): string {
  const cleaned = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return (cleaned || `id${Date.now().toString(36)}`).slice(0, 128);
}

function normalizeQuoteStatus(status: string): QuoteStatus {
  if (
    status === 'rascunho' ||
    status === 'enviado' ||
    status === 'aprovado' ||
    status === 'recusado'
  ) {
    return status;
  }
  return 'rascunho';
}

export async function loadCompanyProfile(uid: string): Promise<CompanyProfile> {
  const docPath = `users/${uid}/company/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'company', 'profile'));
    if (!snap.exists()) return EMPTY_COMPANY_PROFILE;
    const d = snap.data();
    return {
      companyName: String(d.companyName || ''),
      companyAddress: String(d.companyAddress || ''),
      companyPhone: String(d.companyPhone || ''),
      companyDoc: String(d.companyDoc || ''),
      logoDataUrl: String(d.logoDataUrl || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function saveCompanyProfileToCloud(
  uid: string,
  profile: CompanyProfile
): Promise<void> {
  const docPath = `users/${uid}/company/profile`;
  const docRef = doc(db, 'users', uid, 'company', 'profile');

  const payload = {
    companyName: (profile.companyName || '').trim().slice(0, 160),
    companyAddress: (profile.companyAddress || '').trim().slice(0, 240),
    companyPhone: (profile.companyPhone || '').trim().slice(0, 40),
    companyDoc: (profile.companyDoc || '').trim().slice(0, 40),
    logoDataUrl: (profile.logoDataUrl || '').slice(0, 150000),
  };

  let exists = false;
  try {
    const snap = await getDoc(docRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }

  if (exists) {
    try {
      await updateDoc(docRef, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  }

  try {
    await setDoc(docRef, {
      ownerId: uid,
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export function subscribeUserClients(
  uid: string,
  onData: (clients: QuoteClient[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/clients`;
  const q = query(
    collection(db, 'users', uid, 'clients'),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const next: QuoteClient[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        next.push({
          id: String(d.id || docSnap.id),
          name: String(d.name || ''),
          phone: String(d.phone || ''),
          address: String(d.address || ''),
          email: String(d.email || ''),
          notes: String(d.notes || ''),
        });
      });
      next.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      onData(next);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveClientToCloud(
  uid: string,
  client: QuoteClient,
  isExisting: boolean
): Promise<void> {
  const safeId = sanitizeId(client.id);
  const docPath = `users/${uid}/clients/${safeId}`;
  const docRef = doc(db, 'users', uid, 'clients', safeId);

  const sanitized = {
    name: (client.name || 'Cliente').trim().slice(0, 160) || 'Cliente',
    phone: (client.phone || '').trim().slice(0, 40),
    address: (client.address || '').trim().slice(0, 240),
    email: (client.email || '').trim().slice(0, 160),
    notes: (client.notes || '').trim().slice(0, 500),
  };

  if (isExisting) {
    try {
      await updateDoc(docRef, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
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
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteClientFromCloud(uid: string, clientId: string): Promise<void> {
  const safeId = sanitizeId(clientId);
  const docPath = `users/${uid}/clients/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'clients', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeUserQuotes(
  uid: string,
  onData: (quotes: Quote[]) => void
): Unsubscribe {
  const colPath = `users/${uid}/quotes`;
  const q = query(
    collection(db, 'users', uid, 'quotes'),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const next: Quote[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        const rawItems = Array.isArray(d.items) ? d.items : [];
        const items: QuoteItem[] = rawItems.map((it: Record<string, unknown>, idx: number) => ({
          id: String(it.id || `item-${idx}`),
          description: String(it.description || ''),
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || 0,
        }));
        next.push({
          id: String(d.id || docSnap.id),
          number: String(d.number || ''),
          clientId: String(d.clientId || ''),
          clientName: String(d.clientName || ''),
          clientPhone: String(d.clientPhone || ''),
          clientAddress: String(d.clientAddress || ''),
          issueDate: String(d.issueDate || ''),
          validUntil: String(d.validUntil || ''),
          status: normalizeQuoteStatus(String(d.status || 'rascunho')),
          items,
          discount: Math.max(0, Number(d.discount) || 0),
          total: Math.max(0, Number(d.total) || 0),
          notes: String(d.notes || ''),
        });
      });
      next.sort((a, b) =>
        `${b.issueDate || ''}${b.number || ''}`.localeCompare(`${a.issueDate || ''}${a.number || ''}`)
      );
      onData(next);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function saveQuoteToCloud(
  uid: string,
  quote: Quote,
  isExisting: boolean
): Promise<void> {
  const safeId = sanitizeId(quote.id);
  const docPath = `users/${uid}/quotes/${safeId}`;
  const docRef = doc(db, 'users', uid, 'quotes', safeId);

  const safeItems = (quote.items.length > 0
    ? quote.items
    : [{ id: 'i1', description: 'Serviço técnico', quantity: 1, unitPrice: 0 }]
  )
    .slice(0, 40)
    .map((it, idx) => ({
      id: sanitizeId(it.id || `i${idx + 1}`),
      description: (it.description || 'Serviço').trim().slice(0, 200) || 'Serviço',
      quantity: Math.max(0.01, Number(it.quantity) || 1),
      unitPrice: Math.max(0, Number(it.unitPrice) || 0),
    }));

  const sanitized = {
    number: (quote.number || 'ORC-001').trim().slice(0, 40) || 'ORC-001',
    clientId: (quote.clientId || '').trim().slice(0, 128),
    clientName: (quote.clientName || 'Cliente').trim().slice(0, 160) || 'Cliente',
    clientPhone: (quote.clientPhone || '').trim().slice(0, 40),
    clientAddress: (quote.clientAddress || '').trim().slice(0, 240),
    issueDate: (quote.issueDate || '').trim().slice(0, 20),
    validUntil: (quote.validUntil || '').trim().slice(0, 20),
    status: normalizeQuoteStatus(quote.status),
    items: safeItems,
    discount: Math.max(0, Number(quote.discount) || 0),
    total: Math.max(0, Number(quote.total) || 0),
    notes: (quote.notes || '').trim().slice(0, 2000),
  };

  if (isExisting) {
    try {
      await updateDoc(docRef, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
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
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function deleteQuoteFromCloud(uid: string, quoteId: string): Promise<void> {
  const safeId = sanitizeId(quoteId);
  const docPath = `users/${uid}/quotes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'quotes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
