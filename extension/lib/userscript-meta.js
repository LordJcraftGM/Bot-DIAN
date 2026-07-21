// ============================================================================
// userscript-meta.js — Parser del bloque ==UserScript== (estilo Tampermonkey).
// Convierte la cabecera en opciones para chrome.userScripts.register().
// ============================================================================

const RUN_AT_MAP = {
  'document-start': 'document_start',
  'document-end': 'document_end',
  'document-idle': 'document_idle',
  'document_start': 'document_start',
  'document_end': 'document_end',
  'document_idle': 'document_idle',
};

/**
 * Extrae metadatos de la cabecera. Devuelve:
 *   { name, description, version, matches[], includes[], runAt, world, grants[] }
 * Si no hay cabecera, devuelve valores por defecto razonables.
 */
export function parseUserScript(code) {
  const meta = {
    name: '',
    description: '',
    version: '',
    matches: [],
    includes: [],
    runAt: 'document_idle',
    world: 'MAIN',
    grants: [],
  };

  const block = extractBlock(code);
  if (!block) return meta;

  const lineRe = /^\s*\/\/\s*@(\S+)\s+(.*)$/;
  for (const raw of block.split(/\r?\n/)) {
    const m = raw.match(lineRe);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    switch (key) {
      case 'name': if (!meta.name) meta.name = val; break;
      case 'description': if (!meta.description) meta.description = val; break;
      case 'version': meta.version = val; break;
      case 'match': meta.matches.push(val); break;
      case 'include': meta.includes.push(val); break;
      case 'run-at': if (RUN_AT_MAP[val]) meta.runAt = RUN_AT_MAP[val]; break;
      case 'grant': meta.grants.push(val); break;
      default: break;
    }
  }

  // Mundo de ejecución: si usa APIs GM_* necesita el mundo aislado con
  // mensajería; si no (@grant none o solo DOM), corre en MAIN para ver los
  // globales de la página (jQuery, DataTable, etc.), como hace el Bot DIAN.
  const usesGm = meta.grants.some((g) => /^GM[._]/i.test(g) || g === 'unsafeWindow');
  meta.world = usesGm ? 'USER_SCRIPT' : 'MAIN';

  return meta;
}

/** Devuelve el texto entre ==UserScript== y ==/UserScript==, o null. */
function extractBlock(code) {
  const m = code.match(/==UserScript==([\s\S]*?)==\/UserScript==/);
  return m ? m[1] : null;
}

/**
 * Construye el objeto de registro para chrome.userScripts a partir de un
 * documento `scripts/{id}` de Firestore. Si el doc no trae matches/runAt/world,
 * los deduce de la cabecera del propio código.
 */
export function toRegistration(scriptDoc) {
  const parsed = parseUserScript(scriptDoc.code || '');
  const matches =
    Array.isArray(scriptDoc.matches) && scriptDoc.matches.length
      ? scriptDoc.matches
      : parsed.matches;
  return {
    id: scriptDoc.id,
    matches,
    js: [{ code: scriptDoc.code || '' }],
    runAt: scriptDoc.runAt || parsed.runAt,
    world: scriptDoc.world || parsed.world,
  };
}
