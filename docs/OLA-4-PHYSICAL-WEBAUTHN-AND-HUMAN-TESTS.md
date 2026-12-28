# TRAMA Full Orbit — Taxonomía de Verificación, Validación Física WebAuthn y Protocolo de Pruebas Humanas (`v0.3.0-full-orbit`)

> **Transparencia metodológica estricta (4 categorías separadas):**
> Para evitar cualquier ambigüedad ante evaluadores, TRAMA clasifica toda evidencia de prueba en **cuatro categorías independientes** y jamás presenta recorridos automatizados o asistidos por IA como pruebas humanas o de hardware físico:
> 1. **Categoría 1 — Pruebas Automatizadas y Autenticadores Virtuales P-256 (`EJECUTADAS Y VERIFICADAS`):** `15` suites Vitest (`64/64` tests) + scripts E2E sobre **Stellar Testnet real** con autenticadores virtuales WebAuthn `secp256r1` (`CD2GK44V...`, `CBES5UTQ...`, `CBEUYOZM...`, `CAESPXRI...`).
> 2. **Categoría 2 — Recorridos en Navegador Público Asistidos por Agente de IA (`EJECUTADOS Y VERIFICADOS`):** Ejecución completa sobre `https://trama-full-orbit.vercel.app/` operada por un **agente de IA en navegador** (incluyendo el recorrido del **28-dic-2026** de Fotografía de Eventos por `2.50 USDC` con disputa y reparto arbitral `50/50`, contrato `CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE`, `7` recibos confirmados y saldo final `0.00 USDC`). **No constituye una sesión de participante humano independiente.**
> 3. **Categoría 3 — Exploración y Pruebas Humanas (`DOCUMENTADAS CON PRECISIÓN`):**
>    - *Exploración informal inicial (`v0.2.0-testnet`, Danilo — colaborador del ecosistema Stellar):* Comprendió inmediatamente la propuesta de valor en portada, pero no logró completar el flujo del fotógrafo cuando se exigía wallet Web3 previa.
>    - *Validación funcional interna del desarrollador (`Ola 4B`, `https://trama-full-orbit.vercel.app/`):* Detectó en pruebas reales `BUG-FO-001` (necesidad del 3er rol Árbitro en Demo Guiada) y `BUG-FO-002` (techo de tarifa previo al piso `CAP-0062` en Testnet), ambos resueltos y verificados on-chain.
>    - *Sesiones de usabilidad con participantes humanos externos independientes (`Recorrido B` / re-test con Danilo):* **Pendientes de ejecución post-sprint.**
> 4. **Categoría 4 — Pruebas con Autenticadores Biométricos Físicos (`F1–F6` — `PENDIENTES DE EJECUCIÓN EN HARDWARE FÍSICO`):** Ningún dispositivo biométrico físico (Windows Hello, Touch ID, Android, iOS) se declara como validado hasta ejecutarse físicamente y registrar su `tx_hash` real en la matriz inferior.

---

## Parte 1 — Registro Verificado del Recorrido Público Asistido por Agente de IA (Categoría 2 · 28-Dic-2026)

| Campo auditado | Evidencia verificada en Soroban RPC, Horizon y Neon (`trama-full-orbit-db`) |
| :--- | :--- |
| **Tipo de ejecución** | **Agente de IA operando el navegador público** (no participante humano externo) |
| **URL y acuerdo** | `https://trama-full-orbit.vercel.app/acuerdos/santiago-stage-summit-4ac1f43260a14e5a` (`TRAMA-MY7V47UI-DEEE`) |
| **Plantilla y monto** | `Event Photography` (Demo Guiada de 3 roles: Contratante, Prestador y Árbitro) · **`2.50 USDC`** (`0%` comisión TRAMA, `0.3%` TW) |
| **Ventana temporal** | `2026-12-28T22:42:17.661Z` → `2026-12-28T22:44:52.625Z` (`2 min 35 s` extremo a extremo) |
| **Contrato oficial TW V2** | `CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE` (`WASM e0cfb835862c4bef48e4f308b08d2a4b2fcd163a4ceb6c6e692b9afa604a65bf`) |
| **7 Recibos On-Chain (`617,637 stroops` totales)** | 1. `deploy_escrow` (L`6494820`): `525448b0e58a01787fae098c0f9bbbed5526398352a29add5abb58b160000384`<br>2. `fund_escrow` `2.50 USDC` (L`6494822`): `74450915ce865723f6492e4dc4010e51eddc7adf376cd88e7e15d0fe2a671427`<br>3. `milestone_checkin` PIN (L`6494827`): `761ea30deba916b5346aea0eea193ec4babfab265ddfdeaf82a943ff44db7e56`<br>4. `approve_and_release` H1 `0.997 USDC` netos (L`6494832`): `ad22210583b5fd0167e9835066efccc011b875c377a400bf95456c60acdc7b7d`<br>5. `milestone_evidence` H2 `SHA-256` (L`6494837`): `4e81f5b32f1ce9325ee4b6d331aca1c52c9075f0aaaa0879c3366fa470c81721`<br>6. `milestone_dispute` H2 (L`6494842`): `fd617d58f5da9418b1b7901957ed6fec6b956a836727d0a41bc0c8843c1f7da1`<br>7. `dispute_resolve` H2 `50/50` (L`6494846`): `952bc80d456131880cf414c12844de5d094ac5cd28f2b80d02c89d23b86b3405` |
| **Cuadratura financiera final** | Prestador neto: **`1.7447500 USDC`** (`0.997 + 0.74775`) · Reembolso neto Cliente: **`0.7477500 USDC`** · Protocolo TW (`0.3%`): **`0.0075000 USDC`** · Saldo final contrato SAC: **`0.0000000 USDC`** · Reserva `Pool C`: **`settled`** |

---

## Parte 2 — Instrucciones Breves para Pruebas Físicas WebAuthn (`F1`, `F2`, `F4` y Complementarias)

Ejecutar sobre **`https://trama-full-orbit.vercel.app/`** (`rpId = trama-full-orbit.vercel.app`, HTTPS activo). Tiempo estimado para `F1 + F2 + F4`: **8–10 minutos**.

### Prueba F1 — Computador: Registro con Passkey Física y Lazy Deploy (`0` TXs al crear)
1. Abre `https://trama-full-orbit.vercel.app/nuevo?role=provider` en tu computador (Chrome, Edge o Safari).
2. Deja seleccionada la plantilla **Fotografía de Eventos**, pulsa **"Crear propuesta y enlace"** → **"Crear cuenta con Passkey (Huella / Face ID / PIN)"** y confirma con **Windows Hello / Touch ID**.
3. **Qué verificar:** Se asigna de inmediato una Smart Account determinística **`C...`** con `0 XLM`, se genera el enlace de invitación sin desplegar aún el contrato en Soroban (`Lazy Deploy`: `0` transacciones al registrarse). Copia el enlace de invitación.

### Prueba F2 — Teléfono (Android / Móvil): Registro con Biometría y Aceptación del Acuerdo
1. Abre en tu teléfono el enlace de invitación copiado en `F1`.
2. Pulsa **"Aceptar propuesta"** → **"Crear cuenta con Passkey"** y confirma con tu **huella digital / reconocimiento facial / PIN del teléfono** (sin instalar extensiones).
3. **Qué verificar:** Tu cuenta `C...` móvil queda registrada como contratante del acuerdo y el estado avanza a `Pendiente de depositar custodia`.

### Prueba F4 — Autorización Financiera Patrocinada (`0 XLM`), Liberación y Comprobante Digital
1. En el teléfono (Contratante), pulsa **"Obtener USDC de prueba primero"** (`+5.00 USDC` Testnet) y luego **"Depositar ... USDC en custodia"**.
2. **Qué verificar antes de firmar:** El modal muestra monto bruto, comisión `0.3%` Trustless Work, `0%` TRAMA, neto al prestador y **"Comisión de red cubierta por TRAMA"**.
3. Autoriza con tu Passkey física: TRAMA despliega `C...` bajo demanda (`Lazy Deploy`), despliega el contrato oficial Trustless Work V2 vía Factory y fondea con **`0 XLM` en la cuenta del usuario**.
4. Revela el **PIN de 6 dígitos** en el teléfono, ingrésalo desde el computador (Prestador) para el **Check-in (Hito 1)**, libera el Hito 1 en **1 sola firma** desde el teléfono y abre **"Comprobante digital (PDF / JSON)"**.

*(Pruebas complementarias opcionales: **F3** en iOS/Safari si hay iPhone/iPad disponible; **F5** recuperación en ventana incógnito / 2º dispositivo con `"Ya tengo una Passkey"`; **F6** alta y revocación on-chain de Passkey de respaldo en el panel de seguridad de la cuenta `C...`).*

### Matriz de Estado de Pruebas Físicas WebAuthn (Categoría 4)

| ID | Caso de prueba físico | Plataforma / Autenticador | Estado actual | Evidencia automatizada equivalente (Cat. 1 — Virtual P-256) |
| :--- | :--- | :--- | :--- | :--- |
| **F1** | Registro Passkey Desktop + Lazy Deploy (`0` TXs al crear) | Windows Hello / Touch ID | **PENDIENTE PRUEBA FÍSICA** | Verificado con autenticador virtual P-256 (`CD2GK44V...`) |
| **F2** | Registro biométrico móvil y aceptación desde teléfono | Biometría / PIN Android | **PENDIENTE PRUEBA FÍSICA** | Verificado en viewport móvil `320px–390px` + virtual P-256 |
| **F3** | Registro / firma desde iOS (si hay dispositivo disponible) | Face ID / Touch ID iOS | **PENDIENTE / SUJETO A DISPOSITIVO** | No reclamado sin hardware físico iOS |
| **F4** | Autorización financiera Passkey + patrocinio `0 XLM` + Certificado | Biometría física | **PENDIENTE PRUEBA FÍSICA** | Verificado on-chain en `CD2GK44V...` y `CBES5UTQ...` |
| **F5** | Recuperación con `localStorage` vacío / 2º dispositivo | Passkey sincronizada / caBLE | **PENDIENTE PRUEBA FÍSICA** | Verificado contra `getLedgerEntries` Soroban RPC |
| **F6** | Alta de Passkey de respaldo (`ContextRule 1+`) + revocación on-chain | 2 autenticadores físicos | **PENDIENTE PRUEBA FÍSICA** | Verificado on-chain en `docs/evidence/OLA-2-USER-FIRST-E2E.md` |

---

## Parte 3 — Protocolo para Futuras Sesiones Humanas Independientes (Categoría 3)

Se rige por [`docs/OLA-3-USER-TEST-PROTOCOL.md`](./OLA-3-USER-TEST-PROTOCOL.md):
- **Recorrido A (Evaluador humano externo en Demo Guiada de 3 roles):** Pendiente de registro con participante externo (el recorrido del 28-dic-2026 en `CDKE2TPW...` queda registrado en la Parte 1 bajo **Categoría 2: Agente de IA**).
- **Recorrido B (Usuario humano externo sin experiencia blockchain / re-test con Danilo):** Pendiente de coordinación post-entrega para contrastar empíricamente la eliminación de la barrera Web3 detectada en `v0.2.0-testnet`.
