# TRAMA Full Orbit — Taxonomía de Verificación, Validación Manual en Dispositivos y Protocolo de Pruebas Humanas (`v0.3.6-full-orbit`)

> **Transparencia metodológica estricta (4 categorías separadas):**
> Para evitar cualquier ambigüedad ante evaluadores, TRAMA clasifica toda evidencia de prueba en **cuatro categorías independientes** y jamás presenta recorridos automatizados, asistidos por IA o ejecutados por el desarrollador como estudios con participantes externos independientes:
> 1. **Categoría 1 — Pruebas Automatizadas y Autenticadores Virtuales P-256 (`EJECUTADAS Y VERIFICADAS`):** `22` suites Vitest (`95/95` tests deterministas, `100%` ejecutables offline) + scripts E2E sobre **Stellar Testnet real** con autenticadores virtuales WebAuthn `secp256r1` (`CD2GK44V...`, `CBES5UTQ...`, `CBEUYOZM...`, `CAESPXRI...`, `CDKWUUAY...` con retiros patrocinados de contratante `0.50 USDC` y prestador `0.25 USDC` + reconexión en storage vacío). *Las aserciones programáticas jamás se reportan como biometría física.*
> 2. **Categoría 2 — Recorridos en Navegador Público Asistidos por Agente de IA (`EJECUTADOS Y VERIFICADOS`):** Ejecución completa sobre `https://trama-full-orbit.vercel.app/` operada por un **agente de IA en navegador** (incluyendo el recorrido del **28-dic-2026** de Fotografía de Eventos por `2.50 USDC` con disputa y reparto arbitral `50/50`, contrato `CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE`, `7` recibos confirmados y saldo final `0.00 USDC`). **No constituye una sesión de participante humano independiente.**
> 3. **Categoría 3 — Exploración y Pruebas Humanas (`SEPARADAS ENTRE DESARROLLADOR, PERFIL ECOSISTEMA STELLAR Y PERFIL NO-WEB3`):**
>    - *Exploración informal inicial sobre baseline (`v0.2.0-testnet`, Danilo — colaborador del ecosistema Stellar):* Comprendió inmediatamente la propuesta de valor en portada, pero no logró completar el flujo del fotógrafo cuando se exigía wallet Web3 previa.
>    - *Validación manual completa del desarrollador en dispositivos reales (`28–29 dic 2026`, `https://trama-full-orbit.vercel.app/`):* Recorrido completo entre **computador Windows** y **dispositivo Android** utilizando Passkeys WebAuthn (sin atribuir mecanismos biométricos específicos de hardware no auditados individualmente), documentado en el [video demostrativo en inglés de `1:56`](https://youtu.be/NnNQRZPsFJM) y en el acuerdo liquidado `encuentro-escenico-santiago-123ad8a2a5a0850d` (contrato oficial TW V2 `CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF`, `1.00 USDC` → `0.40 + 0.60 USDC`, neto `0.9970 USDC`, `7` recibos confirmados y saldo final `0.00 USDC`), además de la detección y verificación de `BUG-FO-001` a `BUG-FO-006` (incluyendo reconexión de Passkey existente y renovación de autorización diferida expirada).
>    - *Validación manual del desarrollador sobre el despliegue público `v0.3.6` (`31 dic 2026`, `https://trama-full-orbit.vercel.app/`):* Finalización confirmada de las pruebas manuales planificadas por el desarrollador, incluyendo una transferencia patrocinada confirmada de **`0.2500000 USDC`** (`USDC_SAC.transfer` desde `CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ` hacia `GCXLSIPDEFUVOXEMXXHYWAT3NXU5H5CEHWXBP74BMJ45XT7H7OEZ642D`, `sorobanCredentialsAddressV2`, `0.0013079 XLM` patrocinados, Ledger `#6545525`) — [Horizon TX `2c031240...`](https://horizon-testnet.stellar.org/transactions/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e) ([`docs/evidence/v036-developer-manual-transfer-2026-12-31.json`](./evidence/v036-developer-manual-transfer-2026-12-31.json)). Registrada estrictamente como validación manual del desarrollador, sin atribuir resultados específicos de hardware, conteos individuales de prompts o sesiones con usuarios externos no documentados.
>    - *Sesiones independientes con evaluadores externos ([`docs/OLA-3-USER-TEST-PROTOCOL.md`](./OLA-3-USER-TEST-PROTOCOL.md)):* Protocolo preparado diferenciando (a) **evaluador con experiencia en Stellar (Danilo)** y (b) **persona sin experiencia Web3** — **ejecución externa pendiente**.
> 4. **Categoría 4 — Matriz de Dispositivos Físicos WebAuthn (`F1–F6` — `PARCIALMENTE VERIFICADA POR EL DESARROLLADOR`):** Se registran como verificados por el desarrollador únicamente los escenarios efectivamente ejecutados en **computador Windows** y **dispositivo Android**; **iOS (`F3`)** y los escenarios físicos no ejecutados (**`F6`** alta/revocación física con dos autenticadores físicos y recuperación cruzada fuera de la sesión probada) permanecen explícitamente como **`PENDIENTE`**.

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

### Matriz de Estado de Pruebas en Dispositivos Físicos WebAuthn (Categoría 4)

| ID | Caso de prueba en dispositivo | Plataforma probada | Estado actual | Evidencia verificable (On-Chain Testnet / Automatizada) |
| :--- | :--- | :--- | :--- | :--- |
| **F1** | Registro Passkey en computador + Lazy Deploy (`0` TXs al crear) | Computador **Windows** (autenticador WebAuthn del dispositivo, sin atribuir mecanismo biométrico específico) | **VERIFICADO MANUALMENTE POR DESARROLLADOR (28–29 Dic 2026)** | Acuerdo real [`encuentro-escenico-santiago-123ad8a2a5a0850d`](https://trama-full-orbit.vercel.app/acuerdos/encuentro-escenico-santiago-123ad8a2a5a0850d) · Smart Accounts `CA6POHFM...XZRBDT` y `CA7BUH2I...U7E3TQ` · [Video `1:56`](https://youtu.be/NnNQRZPsFJM) |
| **F2** | Acceso con Passkey desde teléfono y aceptación del acuerdo | Dispositivo **Android** (autenticador WebAuthn del dispositivo, sin atribuir mecanismo biométrico específico) | **VERIFICADO MANUALMENTE POR DESARROLLADOR (28–29 Dic 2026)** | Aceptación bidireccional Passkey verificada tras `BUG-FO-004` + liquidación completa en contrato [`CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF`](https://viewer.trustlesswork.com/testnet/v2/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF) |
| **F3** | Registro y firma Passkey desde iOS / Safari | iPhone / iPad (iOS) | **PENDIENTE (NO EJECUTADO EN HARDWARE iOS)** | No reclamado sin dispositivo iOS físico |
| **F4** | Autorización financiera Passkey + patrocinio `0 XLM` + Certificado Digital (`PDF / JSON`) | Computador **Windows** + dispositivo **Android** | **VERIFICADO MANUALMENTE POR DESARROLLADOR (28–29 Dic 2026)** | Contrato TW V2 `CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF` (`1.00 USDC`: `0.40 + 0.60 USDC`, neto `0.9970 USDC`, `7` recibos, saldo final `0.00 USDC`) |
| **F5** | Reconexión de Passkey existente / recuperación en segundo navegador o dispositivo | Reconexión de Passkey existente verificada en sesión real post-`BUG-FO-005`; recuperación cruzada en dispositivo limpio adicional pendiente | **PARCIAL (RECONEXIÓN VERIFICADA POR DESARROLLADOR; RECUPERACIÓN CRUZADA PENDIENTE)** | Verificado manualmente el 29-dic-2026 sobre `encuentro-escenico-santiago-123ad8a2a5a0850d` + suite `bug-fo-005` contra `getLedgerEntries` |
| **F6** | Alta de Passkey de respaldo (`ContextRule 1+`) + revocación on-chain | 2 autenticadores físicos independientes | **PENDIENTE EN HARDWARE FÍSICO** | Verificado on-chain con autenticadores virtuales P-256 en `docs/evidence/OLA-2-USER-FIRST-E2E.md` |

---

## Parte 3 — Protocolo Diferenciado para Sesiones Humanas Independientes (Categoría 3 · Decisión D6)

Se rige por [`docs/OLA-3-USER-TEST-PROTOCOL.md`](./OLA-3-USER-TEST-PROTOCOL.md), separando estrictamente **dos perfiles de evaluadores externos independientes**:
- **Perfil 3A — Conocedor del ecosistema Stellar (ej. Danilo):** Prueba focalizada de 5–6 minutos para contrastar empíricamente la resolución del bloqueo previo en `v0.2.0-testnet` (flujo completo del fotógrafo con Passkeys / `0 XLM`, más inspección opcional en Modo Avanzado). **Estado: Pendiente de sesión con Danilo.**
- **Perfil 3B — Persona sin experiencia Web3 (cero conocimientos de cripto, wallets o Stellar):** Prueba no asistida de 5–7 minutos en **Modo Simple** para validar comprensión en primeros 10 segundos, claridad de montos/protección, firma con su dispositivo y descarga de comprobante PDF. **Estado: Pendiente de sesión externa.**
