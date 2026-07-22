# Integración ERP ↔ AxisJS Extensions

La extensión comparte el proyecto Firebase del ERP: **`axis-js-software`**. No tiene
pantalla de login: **el ERP inicia la sesión por SSO**. Cuando entras al ERP, este
pide un *custom token* a una Cloud Function y se lo pasa a la extensión, que inicia
sesión sola con tu misma identidad. El claim **`plataforma: true`** (dueño) es lo que
habilita el panel Admin.

```
ERP SPA (ya logueado)                Cloud Function                 Extensión (service worker)
─────────────────────                ──────────────                 ──────────────────────────
onAuthStateChanged  ──►  httpsCallable('emitirTokenExtension')  ──►  chrome.runtime.sendMessage
activarExtensionAxis()        crea custom token (Admin SDK)            {type:'AXIS_LOGIN', token}
                                                                       signInWithCustomToken (REST)
                                                                       idToken incluye plataforma/level/empresaId
```

---

## Lo que YA quedó hecho en ambos proyectos

**Extensión (`Bot de Descarga Dian/extension/`)**
- `lib/config.js`: credenciales reales (`axis-js-software`) y colecciones
  `extension_scripts` / `extension_usuarios`.
- `lib/auth.js`: el "admin" de la extensión = claim **`plataforma: true`**.
- `manifest.json`: `externally_connectable` con `axis-js-software.web.app` y
  `.firebaseapp.com`.

**ERP (`ERP-SPA-Axis JS/`)**
- `functions/src/plataforma/token-extension.ts`: callable **`emitirTokenExtension`**
  (compila OK con `tsc`).
- `functions/src/index.ts`: exporta la callable.
- `firestore.rules`: reglas de `extension_scripts` (write solo `esPlataforma()`) y
  `extension_usuarios` (privado por uid), añadidas al ruleset existente.
- `public/src/services/extension-service.js`: `activarExtensionAxis()`.
- `public/src/app.js`: llama a `activarExtensionAxis()` tras validar los claims.

---

## Lo que te queda por hacer (3 pasos)

### 1. Cargar la extensión y copiar su ID
`chrome://extensions` → Modo desarrollador → **Cargar descomprimida** →
carpeta `extension/`. Copia el **ID** que Chrome le asigna y **activa el interruptor
«Permitir user scripts»** (ver README de la extensión).

> Para un ID **estable** entre equipos, publícala como extensión **no listada** en la
> Chrome Web Store, o añade un campo `"key"` al `manifest.json`. Si el ID cambia,
> hay que actualizar el paso 2.

### 2. Poner el ID en el ERP
En `ERP-SPA-Axis JS/public/src/services/extension-service.js`, reemplaza:
```js
const AXIS_EXTENSION_ID = 'PENDIENTE_ID_EXTENSION';
```
por el ID copiado. (Mientras siga en `PENDIENTE...`, la función no hace nada, así que
el ERP ya funciona sin romperse.)

### 3. Desplegar functions y reglas
```bash
cd "ERP-SPA-Axis JS"
firebase deploy --only functions:emitirTokenExtension,firestore:rules
```
Luego `firebase deploy --only hosting` (o tu flujo habitual) para publicar el SPA con
el nuevo `extension-service.js`.

---

## Pestaña "Extensiones" en Configuración (nivel 3+)

Se añadió una pestaña **Extensiones** dentro de **Configuración** para que los propios
usuarios instalen/activen la extensión guiados:

- **Acceso:** Configuración ahora se abre desde **nivel 3** (antes solo nivel 5). Las
  pestañas **Usuarios** e **Integración Siigo** siguen siendo **nivel 5** (en la UI y en
  el backend con `exigirContexto(auth, 5)`), así que exponer el módulo no abre huecos.
- **Callable:** `emitirTokenExtension` ahora exige **nivel 3+** (`exigirContexto(auth, 3)`).
  ⚠️ Requiere **redeploy de functions**.
- **La pestaña detecta el estado** consultando a la extensión (`AXIS_STATUS`) y muestra un
  checklist: (1) instalada, (2) "Permitir secuencias de comandos del usuario" activado,
  (3) sesión iniciada — con el botón/guía para cada paso pendiente.

**Límite de Chrome (importante):** una web **no** puede instalar la extensión ni activar
el interruptor por sí sola. El botón "Instalar" abre la Chrome Web Store (cuando publiques
la extensión **no listada** y pongas su URL en `AXIS_WEBSTORE_URL` dentro de
`extension-service.js`). El paso del interruptor solo se puede **guiar** (copiamos la
dirección `chrome://extensions/?id=...` para que el usuario la pegue). La única vía 100%
sin pasos es **force-install por política** en Chrome gestionado.

Archivos tocados: `public/src/modulos/configuracion.js` (pestaña), `router.js`
(nivelMinimo 3), `app.js` (engranaje visible desde nivel 3),
`services/extension-service.js` (detección de estado), y la extensión responde
`AXIS_STATUS` en `background.js`.

## Verificación end-to-end
1. Entra al ERP en Chrome con la extensión cargada → debería activarse sola (mira la
   consola: sin errores; el popup pasa a "sesión iniciada" con tu correo).
2. Como eres **dueño** (`plataforma: true`), aparece la pestaña **Admin** en el popup.
3. Admin → **Nuevo** → pega `Bot.js` → **Importar cabecera** → **Guardar**. El script
   queda en `extension_scripts`.
4. Un usuario normal (level 1..5, sin `plataforma`) ve el catálogo y puede
   activar/desactivar, pero **no** ve la pestaña Admin ni el código.
5. Activa el Bot y abre `https://catalogo-vpfe.dian.gov.co/Document/Received...` →
   corre igual que bajo Tampermonkey.

---

## Posibles tropiezos

- **`createCustomToken` falla con "Permission iam.serviceAccounts.signBlob denied":**
  la cuenta de servicio de las Functions necesita el rol **Service Account Token
  Creator**. En la mayoría de proyectos Firebase ya lo tiene; si no, otórgalo en
  IAM a la service account `axis-js-software@appspot.gserviceaccount.com` (o la que
  usen tus Functions).
- **Los claims no aparecen en la extensión:** el usuario debe tener sesión válida en
  el ERP (los claims `plataforma/level/empresaId` viajan solos en el idToken tras
  `signInWithCustomToken`; no hay que pasarlos a mano).
- **La extensión no recibe el mensaje:** revisa que el dominio del ERP esté en
  `externally_connectable.matches` del `manifest.json` y que el ID en el paso 2 sea
  el correcto.
