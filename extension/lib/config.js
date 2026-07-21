// ============================================================================
// Configuración de AxisJS Extensions
// ----------------------------------------------------------------------------
// Rellena estos valores con los de tu proyecto Firebase y el dominio de tu ERP.
// El API key WEB de Firebase NO es secreto (va embebido en clientes); la
// seguridad real la imponen las Security Rules de Firestore.
// ============================================================================

export const CONFIG = {
  // --- Firebase ---
  // Firebase console → Configuración del proyecto → General → "Tus apps" (Web)
  FIREBASE_API_KEY: 'REEMPLAZA_API_KEY',
  FIREBASE_PROJECT_ID: 'REEMPLAZA_PROJECT_ID',

  // --- Endpoints REST (normalmente no hace falta tocarlos) ---
  IDENTITY_TOOLKIT: 'https://identitytoolkit.googleapis.com/v1',
  SECURE_TOKEN: 'https://securetoken.googleapis.com/v1',
  FIRESTORE_BASE: 'https://firestore.googleapis.com/v1',

  // Colecciones de Firestore
  SCRIPTS_COLLECTION: 'scripts',
  USERS_COLLECTION: 'users',

  // Cada cuánto re-sincronizar el catálogo desde Firestore (minutos)
  SYNC_INTERVAL_MIN: 5,
};

// URL base de la base de datos Firestore (default) para este proyecto.
export function firestoreDb() {
  return `${CONFIG.FIRESTORE_BASE}/projects/${CONFIG.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}
