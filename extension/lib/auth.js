// ============================================================================
// auth.js — Estado de sesión sobre firebase-rest.
//   refreshToken + uid  -> chrome.storage.local  (persistente)
//   idToken + expiración -> chrome.storage.session (memoria, más seguro)
// ============================================================================
import { signInWithCustomToken, refreshIdToken, decodeJwt } from './firebase-rest.js';

const LOCAL_KEY = 'axisAuth';       // { refreshToken, uid }
const SESSION_KEY = 'axisSession';  // { idToken, exp }
const SKEW_MS = 60 * 1000;          // renueva 60s antes de expirar

async function getLocal() {
  const r = await chrome.storage.local.get(LOCAL_KEY);
  return r[LOCAL_KEY] || null;
}
async function setLocal(v) {
  await chrome.storage.local.set({ [LOCAL_KEY]: v });
}
async function getSession() {
  const r = await chrome.storage.session.get(SESSION_KEY);
  return r[SESSION_KEY] || null;
}
async function setSession(v) {
  await chrome.storage.session.set({ [SESSION_KEY]: v });
}

/** Inicia sesión con un custom token del ERP. */
export async function loginWithCustomToken(customToken) {
  const { idToken, refreshToken, expiresIn } = await signInWithCustomToken(customToken);
  const claims = decodeJwt(idToken);
  await setLocal({ refreshToken, uid: claims.user_id || claims.sub || claims.uid || null });
  await setSession({ idToken, exp: Date.now() + expiresIn * 1000 });
  return claims;
}

/** Devuelve un idToken válido (renueva si hace falta) o null si no hay sesión. */
export async function getValidIdToken() {
  const session = await getSession();
  if (session && session.idToken && session.exp - SKEW_MS > Date.now()) {
    return session.idToken;
  }
  const local = await getLocal();
  if (!local || !local.refreshToken) return null;
  try {
    const r = await refreshIdToken(local.refreshToken);
    await setLocal({ refreshToken: r.refreshToken, uid: r.uid || local.uid });
    await setSession({ idToken: r.idToken, exp: Date.now() + r.expiresIn * 1000 });
    return r.idToken;
  } catch (e) {
    // refreshToken revocado/expirado: sesión inválida
    await logout();
    return null;
  }
}

/** { uid, email, admin, name } o null. Basado en los claims del idToken. */
export async function getCurrentUser() {
  const idToken = await getValidIdToken();
  if (!idToken) return null;
  const c = decodeJwt(idToken);
  return {
    uid: c.user_id || c.sub || c.uid || null,
    email: c.email || null,
    name: c.name || null,
    // El dueño de la plataforma (ERP claim `plataforma: true`) es quien puede
    // editar el catálogo. Ese eje es el "admin" de la extensión.
    admin: c.plataforma === true,
    level: c.level ?? null,
    empresaId: c.empresaId ?? null,
  };
}

export async function isLoggedIn() {
  return (await getValidIdToken()) !== null;
}

export async function logout() {
  await chrome.storage.local.remove(LOCAL_KEY);
  await chrome.storage.session.remove(SESSION_KEY);
}
