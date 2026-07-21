// ============================================================================
// firebase-rest.js — Llamadas REST a Firebase (Auth + Firestore) sin el SDK.
// Robusto para el service worker de MV3. Las Security Rules se aplican igual.
// ============================================================================
import { CONFIG, firestoreDb } from './config.js';

// ---------------------------------------------------------------------------
// AUTH — Identity Toolkit / Secure Token
// ---------------------------------------------------------------------------

/** Intercambia un custom token del ERP por idToken + refreshToken. */
export async function signInWithCustomToken(customToken) {
  const res = await fetch(
    `${CONFIG.IDENTITY_TOOLKIT}/accounts:signInWithCustomToken?key=${CONFIG.FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(fbError(data, 'signInWithCustomToken'));
  return {
    idToken: data.idToken,
    refreshToken: data.refreshToken,
    expiresIn: Number(data.expiresIn || 3600),
  };
}

/** Renueva el idToken usando el refreshToken. */
export async function refreshIdToken(refreshToken) {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  const res = await fetch(`${CONFIG.SECURE_TOKEN}/token?key=${CONFIG.FIREBASE_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(fbError(data, 'refreshIdToken'));
  return {
    idToken: data.id_token,
    refreshToken: data.refresh_token,
    expiresIn: Number(data.expires_in || 3600),
    uid: data.user_id,
  };
}

/** Decodifica (sin verificar) el payload de un JWT para leer uid y claims. */
export function decodeJwt(idToken) {
  try {
    const payload = idToken.split('.')[1];
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent(escape(json)));
  } catch (e) {
    return {};
  }
}

function fbError(data, ctx) {
  const msg = data && data.error && (data.error.message || data.error);
  return `[${ctx}] ${msg || 'Error desconocido de Firebase'}`;
}

// ---------------------------------------------------------------------------
// FIRESTORE — documentos REST con Bearer idToken
// ---------------------------------------------------------------------------

/** Lee un documento. Devuelve null si no existe (404). */
export async function getDoc(idToken, path) {
  const res = await fetch(`${firestoreDb()}/${path}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (res.status === 404) return null;
  const data = await res.json();
  if (!res.ok) throw new Error(fbError(data, `getDoc ${path}`));
  return { id: docId(data.name), ...fromFirestore(data.fields || {}) };
}

/** Lista todos los documentos de una colección (paginando). */
export async function listDocs(idToken, collection, pageSize = 300) {
  let out = [];
  let pageToken = '';
  do {
    const url = new URL(`${firestoreDb()}/${collection}`);
    url.searchParams.set('pageSize', String(pageSize));
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(fbError(data, `listDocs ${collection}`));
    for (const d of data.documents || []) {
      out.push({ id: docId(d.name), ...fromFirestore(d.fields || {}) });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return out;
}

/** Crea un documento con id explícito (falla si ya existe). */
export async function createDoc(idToken, collection, id, obj) {
  const url = new URL(`${firestoreDb()}/${collection}`);
  url.searchParams.set('documentId', id);
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestore(obj) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(fbError(data, `createDoc ${collection}/${id}`));
  return { id, ...fromFirestore(data.fields || {}) };
}

/**
 * Crea o actualiza (merge) campos concretos de un documento.
 * Sólo escribe las claves de `obj` (updateMask), sin borrar el resto.
 */
export async function patchDoc(idToken, path, obj) {
  const url = new URL(`${firestoreDb()}/${path}`);
  for (const key of Object.keys(obj)) url.searchParams.append('updateMask.fieldPaths', key);
  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: toFirestore(obj) }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(fbError(data, `patchDoc ${path}`));
  return { id: docId(data.name), ...fromFirestore(data.fields || {}) };
}

/** Borra un documento. */
export async function deleteDoc(idToken, path) {
  const res = await fetch(`${firestoreDb()}/${path}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok && res.status !== 404) {
    const data = await res.json().catch(() => ({}));
    throw new Error(fbError(data, `deleteDoc ${path}`));
  }
  return true;
}

// ---------------------------------------------------------------------------
// Conversión JS <-> formato tipado de Firestore REST
// ---------------------------------------------------------------------------

function docId(name) {
  return name ? name.split('/').pop() : '';
}

export function toFirestore(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = toValue(v);
  return fields;
}

function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, val] of Object.entries(v)) fields[k] = toValue(val);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

export function fromFirestore(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) out[k] = fromValue(v);
  return out;
}

function fromValue(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFirestore(v.mapValue.fields || {});
  return null;
}
