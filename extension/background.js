// ============================================================================
// background.js — Service worker de AxisJS Extensions.
// Orquesta: auth SSO (token del ERP), sincronización del catálogo y registro
// de userscripts activos. Es el único componente con acceso al código.
// ============================================================================
import { CONFIG } from './lib/config.js';
import {
  loginWithCustomToken,
  getValidIdToken,
  getCurrentUser,
  logout,
} from './lib/auth.js';
import {
  fetchCatalog,
  fetchEnabled,
  computeActiveDocs,
  enableScript,
  disableScript,
  createScript,
  updateScript,
  removeScript,
} from './lib/data.js';
import { syncActiveScripts, clearAll } from './lib/engine.js';

let lastErrors = []; // errores del último registro, para mostrar en el popup

// ---------------------------------------------------------------------------
// Sincronización central
// ---------------------------------------------------------------------------

/** Recalcula y reaplica los userscripts activos. Devuelve el estado del popup. */
async function resync() {
  const idToken = await getValidIdToken();
  if (!idToken) {
    await clearAll();
    return { loggedIn: false };
  }
  const user = await getCurrentUser();
  const [catalog, enabled] = await Promise.all([
    fetchCatalog(idToken),
    fetchEnabled(idToken, user.uid),
  ]);
  const activeDocs = computeActiveDocs(catalog, enabled);
  const { errors } = await syncActiveScripts(activeDocs);
  lastErrors = errors;
  return { loggedIn: true, user, catalog, enabled, errors };
}

/** Estado para el popup sin re-registrar (lectura). */
async function getState() {
  const idToken = await getValidIdToken();
  if (!idToken) return { loggedIn: false };
  const user = await getCurrentUser();
  const [catalog, enabled] = await Promise.all([
    fetchCatalog(idToken),
    fetchEnabled(idToken, user.uid),
  ]);
  return { loggedIn: true, user, catalog, enabled, errors: lastErrors };
}

// ---------------------------------------------------------------------------
// Mensajes EXTERNOS — desde la página del ERP (externally_connectable)
// ---------------------------------------------------------------------------
chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg && msg.type === 'AXIS_LOGIN' && msg.customToken) {
        await loginWithCustomToken(msg.customToken);
        const state = await resync();
        sendResponse({ ok: true, user: state.user || null });
        return;
      }
      if (msg && msg.type === 'AXIS_PING') {
        sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
        return;
      }
      if (msg && msg.type === 'AXIS_STATUS') {
        // Estado para la pestaña "Extensiones" del ERP. No expone código ni token.
        const user = await getCurrentUser();
        let userScriptsEnabled = false;
        try {
          if (chrome.userScripts) {
            await chrome.userScripts.getScripts();
            userScriptsEnabled = true;
          }
        } catch (e) {
          userScriptsEnabled = false; // interruptor "Permitir user scripts" apagado
        }
        sendResponse({
          ok: true,
          installed: true,
          loggedIn: !!user,
          user: user || null,
          userScriptsEnabled,
          version: chrome.runtime.getManifest().version,
        });
        return;
      }
      sendResponse({ ok: false, error: 'Mensaje no reconocido.' });
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
    }
  })();
  return true; // respuesta asíncrona
});

// ---------------------------------------------------------------------------
// Mensajes INTERNOS — desde el popup
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      const idToken = await getValidIdToken();
      const needAuth = () => {
        if (!idToken) throw new Error('Sesión no iniciada.');
      };
      const requireOwner = async () => {
        const u = await getCurrentUser();
        if (!u || !u.admin) throw new Error('Requiere ser dueño de la plataforma (claim plataforma).');
        return u;
      };

      switch (msg && msg.type) {
        case 'GET_STATE':
          sendResponse({ ok: true, state: await getState() });
          return;

        case 'RESYNC':
          sendResponse({ ok: true, state: await resync() });
          return;

        case 'ENABLE_SCRIPT': {
          needAuth();
          const u = await getCurrentUser();
          await enableScript(idToken, u.uid, msg.id);
          sendResponse({ ok: true, state: await resync() });
          return;
        }

        case 'DISABLE_SCRIPT': {
          needAuth();
          const u = await getCurrentUser();
          await disableScript(idToken, u.uid, msg.id);
          sendResponse({ ok: true, state: await resync() });
          return;
        }

        case 'LOGOUT':
          await logout();
          await clearAll();
          lastErrors = [];
          sendResponse({ ok: true });
          return;

        // ---- Admin ----
        case 'CREATE_SCRIPT':
          await requireOwner();
          await createScript(idToken, msg.data || {});
          sendResponse({ ok: true, state: await resync() });
          return;

        case 'UPDATE_SCRIPT':
          await requireOwner();
          await updateScript(idToken, msg.id, msg.data || {}, msg.prevVersion);
          sendResponse({ ok: true, state: await resync() });
          return;

        case 'DELETE_SCRIPT':
          await requireOwner();
          await removeScript(idToken, msg.id);
          sendResponse({ ok: true, state: await resync() });
          return;

        default:
          sendResponse({ ok: false, error: 'Mensaje no reconocido.' });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message ? e.message : e) });
    }
  })();
  return true; // respuesta asíncrona
});

// ---------------------------------------------------------------------------
// Ciclo de vida — re-sincroniza al arrancar y periódicamente
// ---------------------------------------------------------------------------
chrome.runtime.onStartup.addListener(() => { resync().catch(() => {}); });
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('axis-resync', { periodInMinutes: CONFIG.SYNC_INTERVAL_MIN });
  resync().catch(() => {});
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'axis-resync') resync().catch(() => {});
});
