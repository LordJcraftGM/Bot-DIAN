// ============================================================================
// Configuración de AxisJS Extensions
// ----------------------------------------------------------------------------
// Rellena estos valores con los de tu proyecto Firebase y el dominio de tu ERP.
// El API key WEB de Firebase NO es secreto (va embebido en clientes); la
// seguridad real la imponen las Security Rules de Firestore.
// ============================================================================

export const CONFIG = {
  // --- Firebase (proyecto compartido con el ERP: axis-js-software) ---
  // Tomado de ERP-SPA-Axis JS/public/src/config/firebase.js
  // El API key WEB no es secreto; la seguridad la imponen las Security Rules.
  FIREBASE_API_KEY: 'AIzaSyAtYWftfcBRYsNk0isxl1RJE0WfGBE-3o8',
  FIREBASE_PROJECT_ID: 'axis-js-software',

  // --- Endpoints REST (normalmente no hace falta tocarlos) ---
  IDENTITY_TOOLKIT: 'https://identitytoolkit.googleapis.com/v1',
  SECURE_TOKEN: 'https://securetoken.googleapis.com/v1',
  FIRESTORE_BASE: 'https://firestore.googleapis.com/v1',

  // Colecciones de Firestore (namespaced para no chocar con las del ERP como
  // `usuarios`, `empresas`, etc.).
  SCRIPTS_COLLECTION: 'extension_scripts',
  USERS_COLLECTION: 'extension_usuarios',

  // Cada cuánto re-sincronizar el catálogo desde Firestore (minutos)
  SYNC_INTERVAL_MIN: 5,
};

// URL base de la base de datos Firestore (default) para este proyecto.
export function firestoreDb() {
  return `${CONFIG.FIRESTORE_BASE}/projects/${CONFIG.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}
