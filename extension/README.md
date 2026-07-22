# AxisJS Extensions

Extensión privada de Chrome (Manifest V3) que ejecuta **scripts prefabricados por
Axis JS Software** al estilo Tampermonkey, pero con autenticación Firebase y
catálogo centralizado. Los usuarios **activan/desactivan** scripts; **no pueden
ver ni editar** el código. Solo el dueño de la plataforma (cuenta con claim
`plataforma: true`) crea/edita scripts desde el panel Admin del popup.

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

Comparte el proyecto Firebase del ERP (**`axis-js-software`**), así que la mayor parte
ya está hecha:

- ✅ `lib/config.js`: credenciales del proyecto y colecciones `extension_scripts` /
  `extension_usuarios`.
- ✅ `manifest.json`: `externally_connectable` con los dominios del ERP.
- ✅ `lib/auth.js`: el "admin" de la extensión es el claim **`plataforma: true`**.

Lo que falta (lado ERP: callable, reglas, ID de la extensión) está detallado en
[`../docs/erp-integration.md`](../docs/erp-integration.md). Las reglas de Firestore
**no** viven aquí: se añadieron al ruleset del ERP (`ERP-SPA-Axis JS/firestore.rules`).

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
