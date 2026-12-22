# TRAMA Full Orbit — Protocolo de Validación Externa (Usuarios y Evaluadores)

Este protocolo breve permite validar la experiencia **User First** de TRAMA (`v0.3.0-full-orbit` sobre **Stellar Testnet**, sin dinero real) con dos perfiles:

1. **Usuarios reales / pilotos externos (ej. Danilo — flujo del fotógrafo)** utilizando Passkeys o billeteras Stellar entre dos sesiones independientes.
2. **Evaluadores internacionales de Stellar Hacks: Full Orbit** utilizando la **Demo Guiada con cambio de rol en 1 clic** (en inglés o español, sin instalar extensiones).

> **Nota importante de diferenciación metodológica:** Las pruebas automatizadas ejecutadas por ingeniería utilizan autenticadores virtuales WebAuthn (`secp256r1`) y navegadores controlados. Las pruebas humanas con biometría física real (Touch ID, Face ID, huella Android, Windows Hello) deben registrarse por separado en la tabla de observación al final de este documento cuando el despliegue candidato independiente esté publicado.

---

## Recorrido A — Evaluador Internacional (Demo Guiada sin instalar wallets, 3–4 minutos)

1. Ingresar a la portada de TRAMA Full Orbit y cambiar el idioma a **`EN`** y la moneda referencial (ej. `USD`, `EUR`, `BRL` o `CLP`) desde la barra superior.
2. En la tarjeta **"Evaluator Quick-Start · Guided Demo"**, elegir una plantilla (`Event Photography`, `Software Development` o `Technical & Home Services`) y pulsar **"Start Guided Demo as Client"**.
3. En la barra superior del acuerdo (`GUIDED DEMO · STELLAR TESTNET`), pulsar **"Switch to Provider"** y luego **"Accept agreement as provider"**.
4. Pulsar **"Switch to Client"** y luego **"Deposit 2.50 USDC into escrow"** → revisar el resumen transparente antes de autorizar (`0.3%` Trustless Work + `"Network fee covered by TRAMA"`) y confirmar.
5. Pulsar **"Reveal organizer PIN & QR code"** para visualizar el PIN de 6 dígitos en pantalla.
6. Pulsar **"Switch to Provider"**, verificar que el PIN presencial aparece listo en el Hito 1 y pulsar **"Confirm on-site Check-in (Milestone 1)"**.
7. Pulsar **"Switch to Client"** y pulsar **"Approve & release ... USDC to provider (1 signature)"** (comprobando el aviso explícito de transferencia inmediata de fondos).
8. Pulsar **"Switch to Provider"**, completar la entrega del siguiente hito (`SHA-256`) y volver a **"Switch to Client"** para liberar el pago final.
9. Abrir la pestaña **"Receipts & transactions"**, pulsar **"Query live contract (Stellar RPC)"** y abrir un recibo en **Stellar Expert** / **Trustless Work Viewer**.

---

## Recorrido B — Flujo Completo del Fotógrafo con Sesiones Reales (Protocolo Danilo, 5–7 minutos)

**Requisitos:** Dos sesiones independientes (ej. celular del fotógrafo + computador/ventana incógnito del cliente, sin extensiones instaladas).

1. **Sesión 1 (Fotógrafo / Prestador):**
   - En la portada, pulsar **"Soy Fotógrafo / Prestador: crear propuesta"**.
   - Verificar la plantilla **Fotografía de eventos** (2 hitos: Check-in PIN/QR + Galería editada SHA-256), ajustar presupuesto (ej. `1.00 USDC` para prueba rápida) y pulsar **"Crear propuesta y enlace para cliente"**.
   - Cuando se abra la ventana de acceso, elegir **"Crear cuenta con Passkey (Huella / Face ID / PIN)"** (verificar que toma segundos y no pide XLM ni frases semilla).
   - Copiar el enlace de invitación generado (`Copiar invitación`).
2. **Sesión 2 (Contratante / Cliente):**
   - Abrir el enlace recibido, pulsar **"Aceptar propuesta como contratante"** y crear su propia Passkey.
   - Pulsar **"Obtener USDC de prueba primero"** (acredita USDC gratuitos de Stellar Testnet en 1 clic) y luego **"Depositar ... USDC en custodia"**.
   - Pulsar **"Mostrar PIN y código QR de organizador"** y dictar el PIN de 6 dígitos al fotógrafo.
3. **Sesión 1 (Fotógrafo):**
   - Ingresar el PIN de 6 dígitos en el Hito 1 y confirmar con su Passkey.
4. **Sesión 2 (Contratante):**
   - Pulsar **"Aprobar y liberar ... USDC al prestador (1 firma)"**.
5. **Sesión 1 (Fotógrafo):**
   - Registrar el enlace de galería y cantidad de fotos en el Hito 2 (`Sellar evidencia SHA-256`).
6. **Sesión 2 (Contratante):**
   - Liberar el pago final en 1 firma.
7. **Ambas sesiones:**
   - Verificar en el menú superior (`USDC`) el saldo recibido por el fotógrafo y los comprobantes on-chain en la pestaña **Comprobantes y transacciones**.

---

## Registro de Observación Humana (Completar tras prueba con usuario externo)

| Participante | Dispositivo / OS / Navegador | Rol originador | ¿Completó los 14 pasos sin asistencia? | Punto de fricción o comentario textual |
| :--- | :--- | :--- | :--- | :--- |
| _Pendiente (ej. Danilo)_ | _Pendiente_ | _Fotógrafo (`provider`)_ | _Pendiente de ejecución humana_ | _No inventar resultados; completar tras sesión real en URL candidata._ |
