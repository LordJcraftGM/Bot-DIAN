# AxisJS Extensions

Extensión privada de Chrome (Manifest V3) que ejecuta **scripts prefabricados por
Axis JS Software** al estilo Tampermonkey, pero con autenticación Firebase y
catálogo centralizado. Los usuarios **activan/desactivan** scripts; **no pueden
ver ni editar** el código. Solo el dueño (cuenta con claim `admin`) crea/edita
scripts desde el panel Admin del popup.

## Arquitectura

| Componente | Archivo | Función |
|---|---|---|
| Service worker | `background.js` | Auth SSO, sincronización, registro de userscripts |
| REST Firebase | `lib/firebase-rest.js` | Auth (custom token/refresh) + Firestore |
| Sesión | `lib/auth.js` | Guarda/renueva tokens (`chrome.storage`) |
| Datos | `lib/data.js` | Catálogo, activados del usuario, CRUD admin |
| Motor | `lib/engine.js` | `chrome.userScripts.register/unregister` |
| Parser | `lib/userscript-meta.js` | Lee la cabecera `==UserScript==` |
| UI | `popup/` | Catálogo, toggles y panel Admin (azul/plateado) |

El código se ejecuta con la API **`chrome.userScripts`** — el único mecanismo que
MV3 permite para correr código almacenado remotamente (lo mismo que usa
Tampermonkey). Los scripts sin APIs `GM_*` corren en el mundo **MAIN**, por lo que
ven los globales de la página (jQuery, DataTable…), igual que el Bot DIAN.

## Configuración

1. Edita [`lib/config.js`](lib/config.js): `FIREBASE_API_KEY` y `FIREBASE_PROJECT_ID`
   (Firebase console → Configuración → app Web). El API key web **no es secreto**.
2. Edita [`manifest.json`](manifest.json) → `externally_connectable.matches`: pon
   el dominio real de tu ERP (reemplaza `https://*.axisjs.com/*`).
3. Publica las reglas de Firestore ([`../firestore.rules`](../firestore.rules)).
4. Configura el backend del ERP y el handshake: ver
   [`../docs/erp-integration.md`](../docs/erp-integration.md).

## Instalación (desarrollo)

1. `chrome://extensions` → activa **Modo desarrollador**.
2. **Cargar descomprimida** → selecciona la carpeta `extension/`.
3. **Activa el interruptor «Permitir user scripts»** de la extensión (ver abajo).

## ⚠️ Interruptor «Permitir user scripts» (Chrome 138+)

Desde Chrome 138, la API `chrome.userScripts` exige un interruptor propio por
extensión (**Permitir user scripts**, en la ficha de la extensión). Sin él, los
scripts **no se registran** aunque la sesión esté iniciada.

- **En desarrollo:** actívalo a mano en `chrome://extensions` → *Detalles*.
- **Despliegue desde el ERP (equipos gestionados):** distribuye la extensión con
  política empresarial (`ExtensionInstallForcelist`) en Chrome gestionado; controla
  el permiso con políticas de extensiones. Google sigue ajustando la activación
  automática para extensiones force-instaladas, así que en algunos entornos puede
  requerirse un **paso único guiado** para que el usuario active el interruptor.

## Uso

- **Usuario:** abre el ERP (inicia sesión) → abre el popup → activa los scripts que
  necesite. Al entrar en un sitio que coincida, el script se ejecuta.
- **Admin:** en el popup aparece la pestaña **Admin** para crear/editar/borrar
  scripts. Con **Importar cabecera ==UserScript==** se autocompletan `@match`,
  `run-at` y mundo desde el propio código.

## Limitaciones conocidas

- *«El usuario no ve el código»* es ocultación a nivel de UI: la extensión necesita
  leer el código para ejecutarlo, así que las reglas permiten `read` del catálogo a
  cualquier usuario autenticado. No es protección criptográfica.
- Solo Chrome/Chromium (usa `chrome.userScripts`). Firefox requeriría build aparte.
