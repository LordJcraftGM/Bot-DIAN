// ============================================================================
// engine.js — Registra/actualiza/da de baja los userscripts activos usando la
// API chrome.userScripts (el mismo mecanismo de Tampermonkey en MV3).
// ============================================================================
import { toRegistration } from './userscript-meta.js';

let worldConfigured = false;

/** Configura una vez el mundo USER_SCRIPT (mensajería/CSP). Idempotente. */
async function ensureWorld() {
  if (worldConfigured) return;
  try {
    await chrome.userScripts.configureWorld({ messaging: true });
  } catch (e) {
    // Ya configurado o no soportado: seguimos.
  }
  worldConfigured = true;
}

/** IDs actualmente registrados en el motor. */
async function registeredIds() {
  try {
    const scripts = await chrome.userScripts.getScripts();
    return scripts.map((s) => s.id);
  } catch (e) {
    return [];
  }
}

/**
 * Sincroniza el conjunto activo. `scriptDocs` es la lista de documentos
 * `scripts/{id}` que deben ejecutarse (activos ∩ habilitados por el usuario).
 * Estrategia: resync total (dar de baja todo y volver a registrar). Como el
 * número de scripts es pequeño, es simple y sin estados intermedios raros.
 * Devuelve { registered: string[], errors: {id, error}[] }.
 */
export async function syncActiveScripts(scriptDocs) {
  await ensureWorld();

  const existing = await registeredIds();
  if (existing.length) {
    try {
      await chrome.userScripts.unregister({ ids: existing });
    } catch (e) {
      /* ignore */
    }
  }

  const registered = [];
  const errors = [];
  for (const doc of scriptDocs) {
    const reg = toRegistration(doc);
    if (!reg.matches || reg.matches.length === 0) {
      errors.push({ id: doc.id, error: 'Sin patrones @match: no se puede registrar.' });
      continue;
    }
    try {
      await chrome.userScripts.register([reg]);
      registered.push(doc.id);
    } catch (e) {
      errors.push({ id: doc.id, error: String(e && e.message ? e.message : e) });
    }
  }
  return { registered, errors };
}

/** Da de baja todos los scripts (p. ej. al cerrar sesión). */
export async function clearAll() {
  const existing = await registeredIds();
  if (existing.length) {
    try {
      await chrome.userScripts.unregister({ ids: existing });
    } catch (e) {
      /* ignore */
    }
  }
}
