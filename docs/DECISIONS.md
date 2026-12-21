# DECISIONS.md — Registro de Decisiones Arquitectónicas (ADRs) y Validaciones Empíricas

## ADR-001: Monolito Modular Simplificado para el Núcleo Funcional (Actualizado Fase 02)

- **Estado:** Aceptada y simplificada en Fase 02
- **Contexto:** Para pasar rápidamente de la arquitectura a un núcleo funcional verificable en **Stellar Testnet**, debemos evitar infraestructura prematura manteniendo las fronteras modulares.
- **Decisión:**
  - Implementar el núcleo funcional con **Next.js (App Router)**, **TypeScript (`strict`)**, **PostgreSQL 16 + Drizzle ORM**, **`@stellar/stellar-sdk` v17**, **Trustless Work Multi-Release** y **`WalletAuthPort`**.
  - **Posponer a fases posteriores (sin eliminar del roadmap):** colas asíncronas (`pg-boss`), automatización avanzada de SLA, arbitraje multisig offline, marketplace abierto, recuperación multidispositivo propia, API pública B2B (`/api/v1`), webhooks salientes, sistema avanzado de reputación y catálogo amplio de plantillas (enfocando la demostración inicial en **cobertura fotográfica de eventos con 2 hitos**).

---

## ADR-002: Integración con Contratos Oficiales Trustless Work Multi-Release V2 en Testnet

- **Estado:** Aceptada y validada en Stellar Testnet
- **Contexto:** Trustless Work opera contratos Soroban auditados/verificados cuyos hashes WASM oficiales en Stellar Testnet son monitoreados directamente por `trustlesswork-indexer-go` (`ESCROW_APPROVED_WASM_HASHES`), además de ofrecer una API REST V2 Beta (`https://beta.api.trustlesswork.com`) autenticada mediante `x-api-key`.
- **Decisión:**
  - Implementar `EscrowPort` sobre el contrato oficial **Trustless Work Multi-Release V2** desplegado en Stellar Testnet (`WASM hash`: `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`) liquidando en Circle Testnet `USDC` (`SAC`: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).
  - Soportar en `EscrowPort` tanto la construcción/verificación Soroban directa contra el WASM oficial de Trustless Work V2 en Stellar RPC (operativa sin bloqueos de credenciales externas) como la integración oficial autenticada mediante `TRUSTLESS_WORK_API_KEY` *(ampliado y consolidado en **`ADR-007`** mediante `HybridTrustlessWorkV2Adapter` y `@trustless-work/escrow-js`)*.

---

## ADR-003: Compatibilidad Smart Accounts (`C...`) vs. Trustless Work y Adopción de Stellar Wallets Kit (`G...`) en MVP

- **Estado:** Validada empíricamente en Stellar Testnet y cerrada para Fase 02
- **Contexto:** Antes de cerrar la estrategia de billeteras se investigó y probó en vivo sobre **Stellar Testnet** (ledgers `6320660`–`6320669`) la compatibilidad real entre **`smart-account-kit` v0.11.1** (contratos OpenZeppelin Smart Account v0.8.0 `c514d35e...`) y **Trustless Work Multi-Release V2** (`3d924165...`), separando la capa de contratos inteligentes de la capa REST API:
  1. **Capa de Contratos Soroban (Compatible):** los contratos de Trustless Work V2 tipan todos los roles y destinatarios con `soroban_sdk::Address`, validan con `require_auth()` y transfieren `USDC` vía `SAC SEP-41`. En la prueba en vivo sobre Testnet, la Smart Account `CCVO3DQXCNUCXKY2SWNTZTJNHEA5ENNZ7ZSB7HTUJMJKUTAC357KV54X` actuó exitosamente como `service_provider` y `receiver` del escrow `CCW2OWVTAFFIANMEMFGDAPAXLUBDGWUKHGT5VHJL6BTIGVHMITXVPCAU`, autorizó `change_milestone_status` mediante `__check_auth` (`txHash`: `206a7c09...`, `cedac817...`) y recibió `0.987 USDC` netos en 2 liberaciones parciales/finales sin requerir trustline clásica.
  2. **Capa API REST V2 de Trustless Work (Incompatible hoy con `C...`):** `beta.api.trustlesswork.com` arma un `TransactionEnvelope` clásico usando al rol firmante como `sourceAccount` externo (`TOKEN_ACCOUNT_NOT_CLASSIC` para `C...`) y ejecuta un preflight en Horizon que rechaza receptores `C...` con `422 ESCROW_RECEIVER_TRUSTLINE_MISSING`.
  3. **Madurez de seguridad de `smart-account-kit`:** el repositorio oficial `stellar/smart-account-kit` declara explícitamente `Unaudited integration software` sobre el SDK, el proxy relayer y el set desplegado v0.8.0, además de requerir infraestructura dedicada de relayer y recuperación multidispositivo de Passkeys.
- **Decisión:**
  1. **No construir gestión propia de claves privadas** en TRAMA.
  2. Implementar `WalletAuthPort` en esta etapa usando **`Stellar Wallets Kit v2` (`@creit-tech/stellar-wallets-kit`) con cuentas no-custodiales `G...`** (incluyendo billeteras web sin instalación como Albedo y extensiones/apps como Varial/Freighter, xBull y LOBSTR), permitiendo operar desde dos sesiones independientes con máxima compatibilidad.
  3. Conservar `WalletAuthPort` preparado para `SmartAccountKitAdapter` (`C...`), cuya viabilidad on-chain contra el contrato de Trustless Work V2 ya quedó demostrada en Testnet, posponiendo su habilitación para usuarios finales hasta contar con auditoría del SDK y flujo seguro de recuperación de Passkeys.

---

## ADR-004: Cero PII On-Chain, Sellado `SHA-256` y Persistencia Local de Recibos

- **Estado:** Aceptada
- **Decisión:** Ningún dato personal, imagen o documento viaja a Soroban. Las evidencias y metadatos sensibles permanecen off-chain; cada registro de cumplimiento genera un compromiso verificable `SHA-256(canonical_payload || salt)` que se ancla en la actualización del hito on-chain, y cada recibo (`txHash`, `ledger`, `contractId`, actor, XDR/evento) se persiste inmediatamente en PostgreSQL (`escrow_transactions`) para superar la ventana de retención de ~7 días de Stellar RPC.

---

## ADR-005: Alcance Reducido a Acuerdo Directo de 2 Hitos (Escenario Fotógrafo de Eventos)

- **Estado:** Aceptada (Fase 02)
- **Decisión:** Acotar el primer MVP funcional a un flujo completo de **Acuerdo Directo compartible por enlace** con **dos hitos diferenciados en `USDC`** sobre el caso de uso de **contratación de un fotógrafo para cubrir un evento** (Hito 1: Check-in presencial con código PIN/QR; Hito 2: Entrega de cobertura fotográfica verificable con `SHA-256`), sin marketplace público.

---

## ADR-006: Reflector en Solo Lectura (`USD/CLP`) y Abstracción `RampPort` (Evaluación Gaian)

- **Estado:** Aceptada y verificada
- **Contexto:**
  - **Reflector (`SEP-40`):** se verificó lectura en vivo sin costo de gas (`simulateTransaction` de `lastprice(Other("CLP"))`) contra el contrato Foreign Exchange Rates Pulse Oracle (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`), obteniendo tasa `USD/CLP` actualizada cada 5 minutos (`14` decimales).
  - **Gaian:** se verificó disponibilidad técnica de su sandbox (`GET https://sandbox.gaian.network/health` -> `200 healthy`) y la arquitectura de su repositorio oficial `Gaian-Network/gaian-stellar-integration` (conciliación por `MEMO_TEXT` en Horizon para desembolsos QR EMVCo/VietQR en el Sudeste Asiático, requiriendo credenciales tenant HMAC `apiKey`/`secretKey` y sin soporte bancario chileno `CLP` confirmado).
- **Decisión:**
  1. Incorporar `ReflectorSep40Adapter` detrás de `FxRatePort` **únicamente en modo solo lectura** para mostrar la equivalencia referencial `USDC ↔ CLP` en la interfaz, sin alterar jamás los montos nominales en `USDC` pactados en el acuerdo.
  2. Mantener `RampPort` como abstracción limpia en el código sin acoplamiento obligatorio a Gaian ni simulación falsa de rieles bancarios chilenos.

---

## ADR-007: Arquitectura Híbrida con `@trustless-work/escrow-js` como Ruta Principal y Soroban RPC como Verificador y Respaldo Técnico

- **Estado:** Aceptada e implementada (`feature/tw-official-hybrid`)
- **Contexto:** Tras auditar la skill oficial `Trustless-Work/trustlesswork-skill` (`constitution.md`, perfiles V1/V2, `@trustless-work/escrow-js`, `@trustless-work/blocks`, `trustlesswork-indexer-go` y `trustlesswork-viewer`):
  1. **Regla de versión del protocolo:** V1 es actualmente la única versión desplegada en Stellar Mainnet, mientras que V2 opera en Beta sobre Stellar Testnet (`https://beta.api.trustlesswork.com`). Mantener `EscrowPort` aísla el dominio ante cualquier cambio de versión según red objetivo.
  2. **Descarte de `@trustless-work/blocks`:** la librería de bloques UI preconstruidos (`1.2.5`) solo soporta V1, exige exponer `NEXT_PUBLIC_API_KEY` en el cliente e introduce formularios genéricos que romperían la experiencia mobile-first libre de jerga cripto de TRAMA.
  3. **Ventajas de `@trustless-work/escrow-js` (`1.0.0-beta.4`) en servidor:** cero dependencias en runtime, `TRUSTLESS_WORK_API_KEY` protegida exclusivamente en servidor, despliegue Factory en 1 sola transacción firmada por el contratante con atribución automática en BackOffice (`X-TW-Platform: trama` → `scope: "mine"`), inyección automática de la wallet oficial de Trustless Work para el `0.3%` de comisión del protocolo y soporte nativo para `approveAndReleaseMilestones` en 1 firma.
  4. **Necesidad técnica de conservar Soroban RPC directo:** indispensable para verificar la verdad on-chain antes de operaciones críticas (`Article II.3`), confirmar recibos en modo solo lectura ante `STELLAR_TX_SUBMITTED_INDEXER_LAGGING` o timeouts HTTP sin duplicar transacciones, patrocinar gas mediante `FeeBumpTransaction` cuando una cuenta carezca de `XLM` y habilitar futuras Smart Accounts `C...`.
- **Decisión:**
  1. Adoptar `HybridTrustlessWorkV2Adapter` como implementación principal de `EscrowPort`, enrutando por defecto todas las operaciones de cuentas `G...` a través de **`@trustless-work/escrow-js`** en servidor.
  2. Eliminar cualquier fallback con cuentas aleatorias para el destinatario de la comisión del protocolo Trustless Work (`0.3%` = `30 bps`), utilizando exclusivamente la dirección oficial provista por el protocolo.
  3. Validar estrictamente la conversión sin pérdida entre el porcentaje entero exigido por Core API v2 (`0..99`) y los basis points del contrato Soroban (`0..9900`), dejando `TRAMA_PLATFORM_FEE_PERCENT` (valor por defecto `1`) documentado y parametrizable únicamente como referencia de prueba y no como tarifa comercial definitiva.
  4. Incorporar la operación combinada de **aprobar y liberar pago en una sola firma** (`approveAndReleaseMilestones`) junto con enlaces oficiales de auditoría en **Trustless Work Escrow Viewer** (`https://viewer.trustlesswork.com/testnet/v2/<contractId>`).
  5. Bloquear reenvíos duplicados: `STELLAR_TX_SUBMITTED_INDEXER_LAGGING` nunca se reintenta, y ante cualquier error de red en `sendTransaction` se consulta primero `getTransaction(txHash)` en Soroban RPC en modo solo lectura, prohibiendo ejecutar automáticamente una segunda escritura por Soroban RPC.

---

## Estado de Incertidumbres Técnicas

| ID | Descripción | Estado en Fase 02 | Evidencia |
| :--- | :--- | :--- | :--- |
| **INC-01** | Compatibilidad de `FeeBumpTransaction` con contratos e indexación de Trustless Work. | **RESUELTA (Compatible)** | Validada en Stellar Testnet (`txHash`: `4fe0b81949c557890d8eb25d5b828f0eb255393dea16aad2e82092c9caddcdd0`, ledger `6320663`) e inspeccionada en `trustlesswork-indexer-go` (indexa por `ESCROW_APPROVED_WASM_HASHES` directamente desde el stream de ledgers). |
| **INC-02** | Selección de wallet para MVP sin custodia propia de llaves privadas. | **RESUELTA** | Uso de `@creit-tech/stellar-wallets-kit` v2 (`G...`) detrás de `WalletAuthPort`. |
| **INC-03** | Viabilidad de Smart Accounts `C...` con contratos Soroban de Trustless Work V2. | **VALIDADA ON-CHAIN / DIFERIDA EN UI** | Probada con éxito en invocación directa Soroban en Testnet (`CCVO3DQX...` sobre escrow `CCW2OWVT...`); bloqueada solo en la capa REST API de TW y pospuesta en UI hasta auditoría de `smart-account-kit`. |
| **INC-04** | Selección de anchor `SEP-24` regulado con rieles `CLP` en Chile para Mainnet. | **ABIERTA (Etapa Mainnet)** | Pendiente de due diligence comercial previo a paso a producción. |
