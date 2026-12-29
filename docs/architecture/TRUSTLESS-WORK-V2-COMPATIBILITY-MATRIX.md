# Matriz Oficial de Compatibilidad — Trustless Work Multi-Release V2 y Arquitectura Híbrida TRAMA

**Versión verificada en Stellar Testnet:** Protocol 25/27 (`Test SDF Network ; September 2015`)  
**Activo de liquidación:** USDC SAC (`SEP-41`: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`)

---

## 1. Verificación del contrato oficial Trustless Work Multi-Release V2

Se inspeccionaron directamente mediante Soroban RPC (`getContractWasmByHash` + `StellarSdk.contract.Spec.fromWasm`) las dos versiones oficiales de WASM desplegadas por Trustless Work en Stellar Testnet:

1. **WASM V2 más reciente (Factory SDK v2 / `@trustless-work/escrow-js`):**
   - Hash SHA-256: `e0cfb835862c4bef48e4f308b08d2a4b2fcd163a4ceb6c6e692b9afa604a65bf`
   - **22 funciones exportadas en ABI:** `__constructor`, `initialize_escrow`, `fund_escrow`, `change_milestone_status`, `approve_milestone`, `approve_milestones`, `change_milestone_approved_flag`, `release_funds`, `release_milestones`, `approve_and_release_milestones`, `dispute_milestone`, `dispute_milestones`, `resolve_dispute`, `withdraw_remaining_funds`, `update_escrow`, `add_milestones`, `get_escrow`, `get_escrow_by_contract_id`, `get_multiple_escrow_balances`, `add_role_addresses`, `remove_role_addresses`, `upgrade`.
2. **WASM V2 indexado previo:**
   - Hash SHA-256: `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`
   - **17 funciones exportadas en ABI:** incluye `initialize_escrow`, `fund_escrow`, `change_milestone_status`, `approve_milestones`, `release_milestones`, `approve_and_release_milestones`, `dispute_milestones`, `resolve_dispute`, `get_escrow`, `update_escrow`.

> **Regla innegociable:** TRAMA utiliza exclusivamente el WASM oficial de Trustless Work Multi-Release V2 sin modificar su bytecode ni construir contratos de escrow propietarios que dupliquen su custodia.

---

## 2. Distinción fundamental de tres niveles

1. **Nivel A — No soportado por la API REST (`beta.api.trustlesswork.com`), pero SÍ soportado nativamente por el contrato oficial TW V2:**
   - Direcciones `C...` (Smart Accounts OpenZeppelin / Passkeys WebAuthn) en roles `approvers`, `service_providers`, `release_signers`, `receiver` y `distributions`. La API REST rechaza `C...` por validación regex de cuentas `G...`, mientras que el contrato Soroban oficial usa `stellar_Asset / Address` agnóstico (`G...` o `C...`).
   - Invocación directa de `withdraw_remaining_funds` y distribuciones mixtas `Map<Address, i128>` con llaves `G...` y `C...` ordenadas en XDR.
2. **Nivel B — Soportado tanto por la API REST / SDK oficial como por el contrato oficial:**
   - Ciclo completo entre cuentas clásicas `G...` (`deploy`, `fund_escrow`, `change_milestone_status`, `approve`, `approve_and_release_milestones`, `release`, `dispute`, `resolve_dispute`, `get_escrow`).
3. **Nivel C — No soportado por el contrato oficial TW V2 (resuelto off-chain en TRAMA sin custodia de fondos):**
   - El struct on-chain `Milestone` contiene `{ description, status, evidence, amount, receiver, approvals, dispute, released }` — **no** almacena `due_date`, prórrogas temporales ni timelocks de reembolso unilateral automático al vencer una fecha.
   - Por seguridad financiera, TRAMA coordina fechas objetivo (`dueDate`), prórrogas bilaterales, invitaciones, plantillas, PIN/QR y compromisos `SHA-256` en su capa de dominio, mientras que cualquier devolución de fondos no liberados se ejecuta estrictamente mediante las primitivas on-chain oficiales (`withdraw_remaining_funds` o `resolve_dispute`) autorizadas por el `dispute_resolver` no custodial acordado.

---

## 3. Matriz obligatoria de compatibilidad (12 operaciones)

| Operación | API REST TW V2 | Contrato Oficial TW V2 | `G-address` | `C-address` (Passkey) | Autorizaciones (`require_auth`) | Patrocinio requerido | Método seleccionado en TRAMA | Evidencia Testnet verificada | Limitaciones / Notas |
|---|---|---|---|---|---|---|---|---|---|
| **1. Creación e inicialización de escrow** | Sí (`G...` únicamente) | Sí (`createCustomContract` + `initialize_escrow`) | Sí | Sí (como rol/receptor) | `client` (vía Factory SDK) o `admin` (vía RPC directo) | Sí para usuarios sin XLM | **Vía 1** (SDK Factory) si `G<->G` sin árbitro custom; **Vía 2** (RPC directo) si interviene `C...` o `arbiterAddress` custom | `CDO3CHBW...`, `CA72VEZF...`, `CDC5SA2U...` | `platform_fee` en bps (`100` = `1%`); strings Soroban <= 90 bytes ASCII |
| **2. Fondeo (`fund_escrow`)** | Sí (`G...`) | Sí (`fund_escrow` + subinvocación `USDC_SAC.transfer`) | Sí | Sí (`CAP-0071-02` `AddressV2`) | `signer` (`require_auth` raíz + subinvocación `USDC_SAC.transfer`) | `FeeBump` (`G...`) / Relayer `{func,auth}` (`C...`) | **Vía 1** (`G<->G`) / **Vía 2** + Relayer (`C...`, `contextRuleIds: [r, r]`) | Tx `8f9c2649...`, `3f719764...`, `9e99d9ec...` | TRAMA verifica post-tx que `onChainBalance >= totalAmountUsdc` (`SEC-02`) |
| **3. Actualización de hitos (Check-in PIN/QR)** | Sí (`G...`) | Sí (`change_milestone_status`) | Sí | Sí (`0 XLM`) | `service_provider.require_auth()` | Sí en `C...` / opcional `FeeBump` en `G...` | **Vía 1** (`G...`) / **Vía 2** + Relayer (`C...`) | Tx `76a1457d...`, `908238a6...`, `3a3b4b79...` | Lockout persistente en PostgreSQL tras 5 intentos fallidos de PIN (`SEC-04`) |
| **4. Presentación de evidencias (`SHA-256`)** | Sí (`G...`) | Sí (`change_milestone_status`) | Sí | Sí (`0 XLM`) | `service_provider.require_auth()` | Sí en `C...` | **Vía 1** (`G...`) / **Vía 2** + Relayer (`C...`) | Tx `104352bb...` | Cero PII/URLs on-chain: solo `sha256:<64-hex>` vinculado por `prepareToken` |
| **5. Aprobación individual (`approve_milestones`)** | Sí (`G...`) | Sí (`approve_milestone` / `approve_milestones`) | Sí | Sí (`0 XLM`) | `approver.require_auth()` | Sí en `C...` | **Vía 1** (`G...`) / **Vía 2** + Relayer (`C...`) | Verificado en suite híbrida + ABI `e0cfb835...` | Bloquea doble aprobación por estado y en contrato |
| **6. Liberación parcial (1 firma combinada Hito 1)** | Sí (`G...`) | Sí (`approve_and_release_milestones([0])`) | Sí | Sí (`0 XLM`) | `signer.require_auth()` (cuando `signer` está en `approvers` y `release_signers`) | Sí en `C...` | **Vía 1** (`G...`) / **Vía 2** + Relayer (`C...`) | Tx `04b120e1...`, `54d636a9...`, `d9e544c4...` | Descuenta `0.3%` oficial TW (`GDDL743M...`) + fee configurable TRAMA |
| **7. Liberación final (`release_milestones` / combinada Hito 2)** | Sí (`G...`) | Sí (`release_milestones` / `approve_and_release_milestones([1])`) | Sí | Sí (`0 XLM`) | `release_signer.require_auth()` | Sí en `C...` | **Vía 1** (`G...`) / **Vía 2** + Relayer (`C...`) | Demo pública `encuentro-escenico-gam-a1f8de` + PoC | Acredita `USDC_SAC` directamente en `G...` o `C...` |
| **8. Apertura de disputas (`dispute_milestones`)** | Sí (`G...`) | Sí (`dispute_milestone` / `dispute_milestones`) | Sí | Sí (`0 XLM`) | Participante autorizado del acuerdo (`approver` / `service_provider`) | Sí en `C...` | **Vía 1** (`G...`) / **Vía 2** + Relayer (`C...`) | Tx `3362f3b5...` (abierta por `C_client` con Passkey) | Solo aplica sobre hitos aún no liberados (`released == false`) |
| **9. Resolución de disputas (`resolve_dispute`)** | Parcial (solo receptores `G...`) | Sí (`resolve_dispute(dispute_resolver, tw_addr, distributions)`) | Sí | Sí (`C...` como `dispute_resolver` y/o receptores) | `dispute_resolver.require_auth()` (`arbiterAddress` no custodial `G...` o `C...`) | Sí en `C...` (`0 XLM`) / opcional `FeeBump` en `G...` | **Vía 2** (Soroban RPC directo + Relayer) cuando el árbitro o los receptores incluyen `C...` | Tx `65a81713...` (`G...` árbitro) y `ce555ca2...` en contrato `CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D` (`C3` Passkey árbitro externo con Lazy Deploy) | Requiere ordenar llaves de `ScMap` por bytes XDR (`G...` antes de `C...`) y validar separación de roles (`arbiter != client/provider/admin`) |
| **10. Distribución mixta `G-address` y `C-address`** | No (rechaza `C...`) | Sí (`Map<Address, i128>` soporta `G...` y `C...` simultáneos) | Sí | Sí | `dispute_resolver.require_auth()` | Según firmante | **Vía 2** (Soroban RPC directo) | Tx `65a81713...` (`0.30 USDC -> C_client` + `0.30 USDC -> C_provider`) | Suma de `distributions` debe coincidir exactamente con el saldo disponible |
| **11. Devolución segura de fondos no liberados** | Parcial (`G...`) | Sí (`withdraw_remaining_funds` en WASM `e0cfb835...` / `resolve_dispute`) | Sí | Sí | `dispute_resolver.require_auth()` (nunca retiro unilateral sin consenso/árbitro) | Según firmante | **Vía 2** (Soroban RPC directo con WASM `e0cfb835...`) | ABI verificada en `e0cfb835...` + distribución verificada en `65a81713...` | El contrato oficial protege al prestador impidiendo que el cliente vacíe unilateralmente la custodia |
| **12. Consultas y reconciliación de estados** | Parcial (Read Model global tiene lag eventual) | Sí (`get_escrow` + `USDC_SAC.balance` vía `simulateTransaction`) | Sí | Sí | Solo lectura (sin firma) | No requiere | Lectura autoritativa vía **Soroban RPC** + enriquecimiento opcional del indexador TW | Endpoint `/api/agreements/[slug]/onchain` activo | TRAMA persiste recibos en PostgreSQL para superar la retención de ~7 días de RPC |

---

## 4. Evaluación comparativa frente a aprendizajes del ecosistema (CENAME)

| Dimensión evaluada | Enfoque observado en CENAME | Decisión arquitectónica en TRAMA Full Orbit |
|---|---|---|
| **Patrocinio de comisiones** | Paymaster mediante `FeeBumpTransaction` sobre cuentas clásicas `G...` | **Arquitectura dual superior:** `OpenZeppelin Relayer Channels` (`{ func, auth }`) para Smart Accounts `C...` con Passkeys (`0 XLM`, sin requerir cuenta `G...` externa del usuario) + `FeeBumpTransaction` acotado (`<= 0.50 XLM`) para usuarios Web3 con wallets `G...`. |
| **Plazos (`dueDate`) y prórrogas** | Gestión de fechas de entrega y prórrogas | Incorporado `dueDate` configurable por hito en el esquema de TRAMA. Dado que el WASM oficial de Trustless Work V2 no almacena timestamps por hito, los plazos y prórrogas bilaterales se gestionan en TRAMA sin alterar el WASM oficial, y cualquier devolución de saldo no liberado pasa por `withdraw_remaining_funds` / `resolve_dispute`. |
| **Transparencia financiera** | Desglose explícito de comisiones | TRAMA muestra en cada acuerdo e hito: monto bruto comprometido, `0.3%` oficial de Trustless Work, parámetro configurable de plataforma TRAMA (`0%` por defecto en Full Orbit Testnet; `1%` histórico en baseline `v0.2.0-testnet`), monto neto exacto a recibir y separación estricta entre tipo de cambio referencial (**Reflector**) y cotización de rampa (**Koywe**). |
| **Posicionamiento** | Nicho vertical de encargos artísticos con NFTs de autoría | TRAMA mantiene su posicionamiento como **motor transversal de acuerdos, evidencias presenciales/digitales (PIN/QR + SHA-256) y pagos protegidos por hitos** reutilizable en fotografía, software, servicios técnicos, fabricación y audiovisual. |
