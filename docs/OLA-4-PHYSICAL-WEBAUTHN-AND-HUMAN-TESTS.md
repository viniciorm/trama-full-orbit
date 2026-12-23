# TRAMA Full Orbit — Ola 4: Validación Física WebAuthn y Protocolo de Pruebas Humanas

Este documento prepara las instrucciones paso a paso y las plantillas de registro para las pruebas físicas y humanas de la **Ola 4B**, una vez publicado el despliegue independiente `https://trama-full-orbit.vercel.app/`.

> **Transparencia metodológica obligatoria (Secciones 5 y 6):**
> - Todas las pruebas completadas hasta la **Ola 4A** corresponden a **pruebas automatizadas sobre Stellar Testnet real utilizando autenticadores virtuales WebAuthn (`secp256r1` P-256)** y sesiones reales de navegador Chromium (`320px` a `1280px`).
> - **Ningún dispositivo biométrico físico ni participante humano externo se reporta como validado antes de ejecutar las sesiones reales en la Ola 4B.** Los cuadros de resultados físicos y humanos permanecen explícitamente marcados como `PENDIENTE DE EJECUCIÓN EN OLA 4B`.

---

## Parte 1 — Instrucciones Simples para Validación Física WebAuthn (Sección 5)

Ejecutar sobre `https://trama-full-orbit.vercel.app/` (con `rpId = trama-full-orbit.vercel.app` y HTTPS activo). Tiempo total estimado: **12–15 minutos**.

### Prueba F1 — Registro con Passkey desde Computador y Creación Diferida (Lazy Deploy)
1. Abre `https://trama-full-orbit.vercel.app/` en tu computador (Chrome, Edge o Safari).
2. Pulsa **"Conectar / Passkey"** → **"Crear cuenta con Passkey (Huella / Face ID / PIN)"** e ingresa un alias de prueba (ej. `Marco Desktop`).
3. Confirma con el autenticador físico del equipo (**Windows Hello**, **Touch ID** o llave física FIDO2).
4. **Qué verificar:**
   - Se asigna instantáneamente una dirección determinística de Smart Account **`C...`** con saldo `0 XLM`.
   - Verifica en Stellar Expert (`https://stellar.expert/explorer/testnet/contract/<TU_DIRECCION_C>`) que el contrato **todavía no fue desplegado on-chain** (`Lazy Deploy`: `0` transacciones consumidas al registrarse y explorar).
5. Ve a `/nuevo`, redacta una propuesta y genera el enlace de invitación confirmando que tampoco exige XLM ni despliega contratos innecesariamente antes de operar financieramente.

### Prueba F2 — Registro desde Android (Biometría / PIN del Dispositivo)
1. Desde un teléfono **Android** (Chrome con Google Password Manager activo), abre el enlace de invitación creado en `F1`.
2. Pulsa **"Aceptar propuesta"** → **"Crear cuenta con Passkey"** y autoriza con tu **huella digital / reconocimiento facial / PIN de bloqueo Android**.
3. Firma la aceptación del acuerdo.
4. **Qué verificar:**
   - El navegador móvil solicita desbloqueo biométrico nativo sin pedir instalar Freighter, Lobstr ni extensiones.
   - La cuenta `C...` móvil queda vinculada como contraparte del acuerdo.

### Prueba F3 — Registro desde iOS / iPadOS (Si hay un dispositivo disponible)
1. Si cuentas con un iPhone o iPad (Safari / Chrome iOS 16+ con iCloud Keychain activo), abre `https://trama-full-orbit.vercel.app/` y crea o accede con una Passkey mediante **Face ID / Touch ID**.
2. *Si no hay un dispositivo iOS disponible durante la Ola 4B, dejar registrado explícitamente como `No probado (sin dispositivo físico iOS disponible)`.*

### Prueba F4 — Despliegue On-Demand, Fondeo Testnet y Autorización Financiera Patrocinada (`0 XLM`)
1. En la sesión del **Contratante**, pulsa **"Obtener USDC de prueba primero"** (`+5.00 USDC` Testnet).
2. Pulsa **"Depositar ... USDC en custodia"**.
3. **Qué verificar antes de tocar el sensor biométrico:**
   - El modal de autorización financiera muestra con claridad el **monto bruto en USDC**, la **comisión del protocolo Trustless Work (`0.3%`)**, la **comisión TRAMA (`0%`)**, el **neto que recibirá el prestador** y la leyenda **"Comisión de red cubierta por TRAMA"**.
4. Autoriza con tu Passkey física.
5. **Qué verificar después de confirmar:**
   - La Smart Account `C...` se despliega automáticamente bajo demanda (`Lazy Deploy` → activa en Soroban) y el escrow oficial Trustless Work V2 se despliega, inicializa y fondea con **`0 XLM` en la cuenta del usuario**.

### Prueba F5 — Recuperación en un Segundo Dispositivo / Almacenamiento Local Vacío
1. Abre una **ventana de incógnito** (almacenamiento `localStorage` vacío) o un **segundo dispositivo** sincronizado con la misma cuenta de Google Password Manager / iCloud Keychain (o escaneando el QR WebAuthn cross-device Bluetooth/caBLE).
2. En `https://trama-full-orbit.vercel.app/`, pulsa **"Conectar / Passkey"** → **"Ya tengo una Passkey"**.
3. Selecciona la Passkey creada en `F1` o `F2`.
4. **Qué verificar:**
   - TRAMA resuelve exactamente la misma dirección **`C...`** verificando la clave pública P-256 contra Soroban RPC y restaura el acceso completo a tus acuerdos sin intervención custodial de TRAMA.

### Prueba F6 — Registro de Passkey de Respaldo (`ContextRule 1+`) y Revocación On-Chain
1. Con tu cuenta `C...` desplegada y conectada, abre el panel de cuenta (`C...`) → **"Seguridad y Passkeys de respaldo"**.
2. Pulsa **"Agregar Passkey de respaldo"** y registra un segundo autenticador (por ejemplo, otro dispositivo vía QR WebAuthn o un segundo perfil/llave).
3. Verifica que aparece listada una nueva regla `ContextRule` activa en el contrato `C...`.
4. Pulsa **"Revocar"** sobre la credencial secundaria y confirma con tu Passkey principal.
5. **Qué verificar:**
   - La revocación ejecuta una transacción real en Soroban Testnet eliminando el signer secundario, y cualquier intento posterior con la credencial revocada es rechazado on-chain.

### Matriz de Registro de Pruebas Físicas WebAuthn (Completar en Ola 4B)

| ID | Caso de prueba físico | Plataforma / OS / Navegador | Autenticador físico | Estado actual | Hash TX / Evidencia Testnet |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **F1** | Registro Passkey Desktop + Lazy Deploy (`0` TXs al crear) | _Pendiente Ola 4B_ | _Windows Hello / Touch ID_ | **PENDIENTE OLA 4B** | _Completar tras prueba física_ |
| **F2** | Registro y aceptación desde Android | _Pendiente Ola 4B_ | _Huella / Biometría Android_ | **PENDIENTE OLA 4B** | _Completar tras prueba física_ |
| **F3** | Registro / firma desde iOS (si hay dispositivo disponible) | _Pendiente Ola 4B_ | _Face ID / Touch ID iOS_ | **PENDIENTE OLA 4B** | _Completar o declarar sin dispositivo_ |
| **F4** | Autorización financiera con Passkey + patrocinio `0 XLM` | _Pendiente Ola 4B_ | _Biometría física_ | **PENDIENTE OLA 4B** | _Completar tras prueba física_ |
| **F5** | Recuperación con `localStorage` vacío / 2º dispositivo | _Pendiente Ola 4B_ | _Passkey sincronizada / caBLE_ | **PENDIENTE OLA 4B** | _Completar tras prueba física_ |
| **F6** | Alta de Passkey de respaldo + revocación on-chain | _Pendiente Ola 4B_ | _2 autenticadores físicos_ | **PENDIENTE OLA 4B** | _Completar tras prueba física_ |

*(Referencia de validación automatizada previa con autenticador virtual `secp256r1` P-256: completada al 100% en Testnet en `docs/evidence/ola3-product-testnet-e2e.json`, contrato `CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS`).*

---

## Parte 2 — Protocolo y Fichas de Validación Humana del Producto (Sección 6)

Se basa en el protocolo operativo [`docs/OLA-3-USER-TEST-PROTOCOL.md`](./OLA-3-USER-TEST-PROTOCOL.md) sin enviar invitaciones externas por cuenta propia.

### Recorrido A — Evaluador Internacional (Desde DoraHacks → Demo Guiada)

**Objetivo:** Confirmar que un juez internacional comprende la propuesta de valor en `< 30 segundos` y completa un acuerdo real en Stellar Testnet sin instalar extensiones ni pedir ayuda.

1. Abrir el enlace público desde la descripción de DoraHacks (`https://trama-full-orbit.vercel.app/`).
2. Seleccionar idioma **`EN`** y moneda referencial (ej. `USD` o `EUR`).
3. Iniciar **Guided Evaluator Demo** eligiendo una de las plantillas (`Event Photography`, `Software Development` o `Technical & Home Services`).
4. Alternar en 1 clic entre **Client** y **Provider** para: aceptar → fondear escrow Testnet → revelar/validar PIN o evidencia → aprobar y liberar Hito 1 → sellar entrega `SHA-256` → aprobar y liberar pago final.
5. Abrir **Receipts & transactions** y verificar el contrato en **Trustless Work Viewer** y **Stellar Expert**.

#### Ficha de Registro — Recorrido A (Completar en Ola 4B)

| Métrica obligatoria | Registro |
| :--- | :--- |
| **Participante / Perfil** | _Pendiente Ola 4B_ |
| **Dispositivo y navegador** | _Pendiente Ola 4B_ |
| **Tiempo total del recorrido (min:seg)** | _Pendiente Ola 4B_ |
| **Errores encontrados** | _Pendiente Ola 4B_ |
| **Bloqueos** | _Pendiente Ola 4B_ |
| **Solicitudes de ayuda** | _Pendiente Ola 4B_ |
| **Comprensión del flujo (1–5 y comentario)** | _Pendiente Ola 4B_ |
| **Percepción de confianza (1–5 y comentario)** | _Pendiente Ola 4B_ |
| **Comprensión de montos y comisiones (`0.3%` TW, `0%` TRAMA, red cubierta)** | _Pendiente Ola 4B_ |
| **Contrato / TXs generados en Testnet** | _Pendiente Ola 4B_ |

---

### Recorrido B — Usuario Real Testnet / Sesión con Danilo (Flujo del Fotógrafo)

**Contexto:** Danilo comprendió inmediatamente la propuesta de valor en `v0.2.0-testnet`, pero no logró completar el flujo del fotógrafo cuando se requería wallet Web3 previa. En esta sesión tú coordinas directamente la invitación con Danilo cuando el despliegue público esté activo.

**Instrucción neutral para entregar al participante (sin guiarle los clics salvo bloqueo):**
> *"Imagina que vas a cubrir un evento como fotógrafo por 1.00 USDC de prueba. Entra a `https://trama-full-orbit.vercel.app/`, crea tu propuesta para el cliente usando tu huella o PIN del dispositivo y envíame por chat el enlace de invitación para que yo lo acepte y financie como cliente. Luego completemos juntos el check-in presencial y la entrega final hasta que recibas el pago completo y veas tus comprobantes."*

#### Ficha de Registro — Recorrido B (Completar en Ola 4B)

| Métrica obligatoria | Registro Participante 1 (ej. Danilo / Usuario externo) |
| :--- | :--- |
| **Perfil (¿experiencia previa en blockchain?)** | _Pendiente Ola 4B_ |
| **Dispositivo / OS / Navegador** | _Pendiente Ola 4B_ |
| **Tiempo total del recorrido (min:seg)** | _Pendiente Ola 4B_ |
| **¿Completó los 14 pasos del flujo del fotógrafo?** | _Pendiente Ola 4B_ |
| **Errores técnicos observados** | _Pendiente Ola 4B_ |
| **Bloqueos de usabilidad (dónde dudó > 15s)** | _Pendiente Ola 4B_ |
| **Solicitudes de ayuda realizadas** | _Pendiente Ola 4B_ |
| **Comprensión del flujo y siguiente acción (1–5 y cita textual)** | _Pendiente Ola 4B_ |
| **Percepción de confianza y protección del dinero (1–5 y cita textual)** | _Pendiente Ola 4B_ |
| **Comprensión de montos, neto (`0.997 USDC`) y comisiones (`0.3%` TW + red cubierta)** | _Pendiente Ola 4B_ |
| **Contrato Soroban y hashes de liberación verificados** | _Pendiente Ola 4B_ |
