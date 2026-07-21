# Integración ERP ↔ AxisJS Extensions

La extensión no tiene pantalla de login: **el ERP inicia la sesión por SSO**. El
backend del ERP genera un *custom token* de Firebase y la página del ERP se lo
entrega a la extensión mediante `chrome.runtime.sendMessage`.

```
ERP backend (Admin SDK)        Página ERP (navegador)          Extensión (service worker)
─────────────────────────      ───────────────────────         ─────────────────────────
createCustomToken(uid)  ──►  fetch token del backend  ──►  sendMessage(EXT_ID, {AXIS_LOGIN})
setCustomUserClaims(admin)                                    signInWithCustomToken (REST)
                                                              guarda idToken/refreshToken
```

---

## 1. Backend del ERP — emitir el custom token

Necesitas el **Firebase Admin SDK** y una *service account* (Firebase console →
Configuración → Cuentas de servicio → Generar nueva clave privada).

```js
// erp-backend: /api/axis/token  (Node.js / Express)
const admin = require('firebase-admin');
admin.initializeApp({
  credential: admin.credential.cert(require('./serviceAccountKey.json')),
});

// Marca UNA vez a las cuentas dueñas como admin (esto activa el panel Admin):
// await admin.auth().setCustomUserClaims('UID_DEL_DUENO', { admin: true });

app.get('/api/axis/token', requireErpSession, async (req, res) => {
  // req.user viene de la sesión ya autenticada del ERP.
  const uid = req.user.firebaseUid;        // usa el mismo uid en ERP y Firebase
  const token = await admin.auth().createCustomToken(uid, {
    // claims opcionales adicionales; el claim admin ya va en el usuario
    empresa: req.user.empresaId || null,
  });
  res.json({ token });
});
```

> **uid consistente:** usa el mismo identificador de usuario en el ERP y en
> Firebase Auth. Así el documento `users/{uid}` (scripts activados) es estable.

---

## 2. Página del ERP — entregar el token a la extensión

En cualquier página del dominio declarado en `externally_connectable`
(`manifest.json`), tras cargar con la sesión iniciada:

```html
<script>
  const AXIS_EXTENSION_ID = 'AQUI_EL_ID_DE_LA_EXTENSION';

  async function axisLogin() {
    const { token } = await fetch('/api/axis/token').then(r => r.json());
    chrome.runtime.sendMessage(
      AXIS_EXTENSION_ID,
      { type: 'AXIS_LOGIN', customToken: token },
      (res) => {
        if (chrome.runtime.lastError) return; // extensión no instalada
        if (res && res.ok) console.log('AxisJS: sesión iniciada', res.user);
      }
    );
  }

  // Llama axisLogin() al cargar el portal (y/o con un botón "Activar AxisJS").
  if (window.chrome && chrome.runtime) axisLogin();
</script>
```

`chrome.runtime.sendMessage(extensionId, ...)` desde una web solo funciona si ese
dominio está en `externally_connectable.matches`. **Edita `manifest.json`** y
sustituye `https://*.axisjs.com/*` por el dominio real de tu ERP.

---

## 3. ID estable de la extensión

Al cargarla sin empaquetar, Chrome le asigna un ID que cambia entre equipos. Para
un ID **fijo** (necesario para el `sendMessage` de arriba):

1. Genera un par de claves y añade el campo `"key"` (clave pública en base64) al
   `manifest.json`, **o**
2. Publícala en el **Chrome Web Store como "no listada"/privada** y usa el ID que
   asigna la Store (recomendado para distribución).

---

## 4. Reglas de Firestore

Están en [`firestore.rules`](../firestore.rules). Publícalas con:

```bash
firebase deploy --only firestore:rules
```

Resumen: leer `scripts` requiere sesión; escribir `scripts` requiere el claim
`admin`; `users/{uid}` es privado de cada usuario.

---

## 5. Sembrar el primer script (el Bot DIAN)

1. Abre el ERP para autenticarte (paso 2) → la extensión queda logueada con tu
   cuenta admin.
2. Abre el popup → pestaña **Admin** → **Nuevo**.
3. Pega el contenido de [`Bot.js`](../Bot.js) en **Código** y pulsa
   **Importar cabecera ==UserScript==**: se autocompletan `@match`, `run-at` y
   mundo (MAIN).
4. **Guardar**. El script aparece en el catálogo de todos los usuarios, listo para
   activar.
