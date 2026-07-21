// ============================================================================
// popup.js — UI de AxisJS Extensions.
// El usuario ve el catálogo y activa/desactiva. El admin (claim) ve el CRUD.
// Nunca se muestra el código a usuarios no-admin.
// ============================================================================
import { parseUserScript } from '../lib/userscript-meta.js';

const $ = (id) => document.getElementById(id);

let state = { loggedIn: false };
let editing = { id: null, version: 1 };

// --- Mensajería con el service worker ---
function send(type, extra = {}) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, ...extra }, (res) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(res || { ok: false, error: 'Sin respuesta.' });
      }
    });
  });
}

// --- Arranque ---
document.addEventListener('DOMContentLoaded', init);

async function init() {
  $('version').textContent = 'v' + chrome.runtime.getManifest().version;
  wireStaticEvents();
  await refresh();
}

async function refresh() {
  const res = await send('GET_STATE');
  state = (res.ok && res.state) ? res.state : { loggedIn: false };
  render();
}

// --- Render principal ---
function render() {
  const logged = !!state.loggedIn;
  const isAdmin = logged && state.user && state.user.admin;

  show('loginView', !logged);
  show('tabs', logged);
  $('logoutBtn').hidden = !logged;
  show('adminTab', isAdmin);

  if (logged) {
    const u = state.user || {};
    $('userLine').textContent = u.email || u.name || u.uid || 'Sesión iniciada';
  } else {
    $('userLine').textContent = 'No autenticado';
    show('catalogView', false);
    show('adminView', false);
    return;
  }

  // Pestaña activa por defecto: catálogo
  const activeTab = document.querySelector('.tab.active')?.dataset.tab || 'catalog';
  selectTab(isAdmin ? activeTab : 'catalog');

  renderCatalog();
  if (isAdmin) renderAdminList();
}

function renderCatalog() {
  const list = $('catalogList');
  list.innerHTML = '';
  const enabled = new Set(state.enabled || []);
  const items = (state.catalog || []).filter((s) => s.active !== false);

  show('catalogEmpty', items.length === 0);

  // Banner de errores de registro
  const errs = state.errors || [];
  const banner = $('catalogErrors');
  if (errs.length) {
    banner.textContent = '⚠ No se pudieron activar: ' +
      errs.map((e) => `${e.id} (${e.error})`).join('; ');
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }

  for (const s of items) {
    list.appendChild(catalogItem(s, enabled.has(s.id)));
  }
}

function catalogItem(s, isOn) {
  const el = document.createElement('div');
  el.className = 'script-item';

  const main = document.createElement('div');
  main.className = 'script-main';
  const matchCount = (s.matches || []).length;
  main.innerHTML =
    `<div class="script-name"></div>` +
    `<div class="script-desc"></div>` +
    `<div class="script-meta">Se ejecuta en ${matchCount} sitio(s)</div>`;
  main.querySelector('.script-name').textContent = s.name || s.id;
  main.querySelector('.script-desc').textContent = s.description || '';

  const sw = document.createElement('label');
  sw.className = 'switch';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = isOn;
  input.addEventListener('change', () => toggleScript(s.id, input));
  const slider = document.createElement('span');
  slider.className = 'slider';
  sw.append(input, slider);

  el.append(main, sw);
  return el;
}

async function toggleScript(id, input) {
  input.disabled = true;
  const type = input.checked ? 'ENABLE_SCRIPT' : 'DISABLE_SCRIPT';
  const res = await send(type, { id });
  if (res.ok && res.state) {
    state = res.state;
  } else {
    input.checked = !input.checked; // revertir en error
  }
  input.disabled = false;
  renderCatalog();
}

// --- Admin: lista ---
function renderAdminList() {
  const list = $('adminList');
  list.innerHTML = '';
  const items = state.catalog || [];
  for (const s of items) {
    const el = document.createElement('div');
    el.className = 'script-item';
    const main = document.createElement('div');
    main.className = 'script-main';
    main.innerHTML =
      `<div class="script-name"></div>` +
      `<div class="script-meta"></div>`;
    main.querySelector('.script-name').textContent = s.name || s.id;
    main.querySelector('.script-meta').innerHTML =
      `<span class="badge ${s.active === false ? 'off' : ''}">` +
      `${s.active === false ? 'inactivo' : 'activo'}</span> ` +
      `v${s.version || 1} · ${(s.matches || []).length} match`;

    const edit = document.createElement('button');
    edit.className = 'btn ghost sm';
    edit.textContent = 'Editar';
    edit.addEventListener('click', () => openEditor(s));

    el.append(main, edit);
    list.appendChild(el);
  }
  show('adminListWrap', true);
  show('editorForm', false);
}

// --- Admin: editor ---
function openEditor(s) {
  editing = { id: s ? s.id : null, version: s ? (s.version || 1) : 1 };
  $('editorTitle').textContent = s ? 'Editar script' : 'Nuevo script';
  $('fName').value = s?.name || '';
  $('fDesc').value = s?.description || '';
  $('fRunAt').value = s?.runAt || 'document_idle';
  $('fWorld').value = s?.world || 'MAIN';
  $('fMatches').value = (s?.matches || []).join('\n');
  $('fActive').checked = s ? s.active !== false : true;
  $('fCode').value = s?.code || '';
  $('deleteScriptBtn').hidden = !s;
  setStatus('editorStatus', '', '');
  show('adminListWrap', false);
  show('editorForm', true);
}

function collectForm() {
  const matches = $('fMatches').value
    .split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return {
    name: $('fName').value.trim(),
    description: $('fDesc').value.trim(),
    runAt: $('fRunAt').value,
    world: $('fWorld').value,
    matches,
    active: $('fActive').checked,
    code: $('fCode').value,
  };
}

async function saveScript(ev) {
  ev.preventDefault();
  const data = collectForm();
  if (!data.name) { setStatus('editorStatus', 'El nombre es obligatorio.', 'err'); return; }
  if (!data.code.trim()) { setStatus('editorStatus', 'El código no puede estar vacío.', 'err'); return; }
  if (data.matches.length === 0) {
    setStatus('editorStatus', 'Define al menos un patrón @match.', 'err'); return;
  }
  setStatus('editorStatus', 'Guardando…', 'info');
  const res = editing.id
    ? await send('UPDATE_SCRIPT', { id: editing.id, data, prevVersion: editing.version })
    : await send('CREATE_SCRIPT', { data });
  if (res.ok) {
    if (res.state) state = res.state;
    setStatus('editorStatus', 'Guardado.', 'ok');
    renderAdminList();
  } else {
    setStatus('editorStatus', res.error || 'Error al guardar.', 'err');
  }
}

async function deleteScript() {
  if (!editing.id) return;
  if (!confirm('¿Borrar este script del catálogo? Esta acción no se puede deshacer.')) return;
  setStatus('editorStatus', 'Borrando…', 'info');
  const res = await send('DELETE_SCRIPT', { id: editing.id });
  if (res.ok) {
    if (res.state) state = res.state;
    renderAdminList();
  } else {
    setStatus('editorStatus', res.error || 'Error al borrar.', 'err');
  }
}

function importHeader() {
  const meta = parseUserScript($('fCode').value);
  if (!$('fName').value && meta.name) $('fName').value = meta.name;
  if (!$('fDesc').value && meta.description) $('fDesc').value = meta.description;
  if (meta.matches.length) $('fMatches').value = meta.matches.join('\n');
  $('fRunAt').value = meta.runAt;
  $('fWorld').value = meta.world;
  setStatus('editorStatus', 'Cabecera importada.', 'ok');
}

// --- Tabs / util ---
function wireStaticEvents() {
  document.querySelectorAll('.tab').forEach((t) => {
    t.addEventListener('click', () => selectTab(t.dataset.tab));
  });
  $('logoutBtn').addEventListener('click', async () => {
    await send('LOGOUT');
    await refresh();
  });
  $('newScriptBtn').addEventListener('click', () => openEditor(null));
  $('closeEditorBtn').addEventListener('click', () => renderAdminList());
  $('editorForm').addEventListener('submit', saveScript);
  $('deleteScriptBtn').addEventListener('click', deleteScript);
  $('importHeaderBtn').addEventListener('click', importHeader);
}

function selectTab(tab) {
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.tab === tab);
  });
  show('catalogView', tab === 'catalog');
  show('adminView', tab === 'admin');
}

function show(id, visible) { $(id).hidden = !visible; }
function setStatus(id, msg, kind) {
  const el = $(id);
  el.textContent = msg;
  el.className = 'status' + (kind ? ' ' + kind : '');
}
