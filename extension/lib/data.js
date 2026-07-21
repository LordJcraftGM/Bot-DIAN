// ============================================================================
// data.js — Operaciones de datos sobre Firestore para catálogo, estado del
// usuario y (para admin) el CRUD de scripts.
// ============================================================================
import { CONFIG } from './config.js';
import { getDoc, listDocs, createDoc, patchDoc, deleteDoc } from './firebase-rest.js';

const SCRIPTS = CONFIG.SCRIPTS_COLLECTION;
const USERS = CONFIG.USERS_COLLECTION;

/** Todos los scripts del catálogo (incluye inactivos; filtra quien consume). */
export async function fetchCatalog(idToken) {
  return listDocs(idToken, SCRIPTS);
}

/** Lista de scriptIds que el usuario ha activado (o [] si no tiene doc). */
export async function fetchEnabled(idToken, uid) {
  const doc = await getDoc(idToken, `${USERS}/${uid}`);
  return (doc && Array.isArray(doc.enabledScripts)) ? doc.enabledScripts : [];
}

/** Persiste la lista de activados del usuario. */
export async function setEnabled(idToken, uid, enabledScripts) {
  return patchDoc(idToken, `${USERS}/${uid}`, { enabledScripts });
}

/** Añade un script a los activados del usuario. */
export async function enableScript(idToken, uid, scriptId) {
  const cur = await fetchEnabled(idToken, uid);
  if (!cur.includes(scriptId)) cur.push(scriptId);
  await setEnabled(idToken, uid, cur);
  return cur;
}

/** Quita un script de los activados del usuario. */
export async function disableScript(idToken, uid, scriptId) {
  const cur = (await fetchEnabled(idToken, uid)).filter((id) => id !== scriptId);
  await setEnabled(idToken, uid, cur);
  return cur;
}

/**
 * Documentos que deben ejecutarse: activos en el catálogo ∩ activados por el
 * usuario. Ordenados según el catálogo.
 */
export function computeActiveDocs(catalog, enabledIds) {
  const set = new Set(enabledIds);
  return catalog.filter((s) => s.active !== false && set.has(s.id));
}

// ---------------------------------------------------------------------------
// ADMIN — CRUD de scripts. Las Security Rules exigen claim admin para escribir.
// ---------------------------------------------------------------------------

function slugify(s) {
  return String(s || 'script')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'script';
}

/** Crea un script nuevo. Genera un id a partir del nombre. */
export async function createScript(idToken, data) {
  const id = `${slugify(data.name)}-${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const doc = {
    name: data.name || 'Nuevo script',
    description: data.description || '',
    matches: data.matches || [],
    runAt: data.runAt || 'document_idle',
    world: data.world || 'MAIN',
    code: data.code || '',
    version: 1,
    active: data.active !== false,
    enabledByDefault: data.enabledByDefault === true,
    createdAt: now,
    updatedAt: now,
  };
  return createDoc(idToken, SCRIPTS, id, doc);
}

/** Actualiza campos de un script existente e incrementa la versión. */
export async function updateScript(idToken, id, data, prevVersion = 1) {
  const patch = {
    ...pick(data, ['name', 'description', 'matches', 'runAt', 'world', 'code', 'active', 'enabledByDefault']),
    version: (Number(prevVersion) || 1) + 1,
    updatedAt: new Date().toISOString(),
  };
  return patchDoc(idToken, `${SCRIPTS}/${id}`, patch);
}

/** Elimina un script del catálogo. */
export async function removeScript(idToken, id) {
  return deleteDoc(idToken, `${SCRIPTS}/${id}`);
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out;
}
