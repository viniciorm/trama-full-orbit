# INTEGRATIONS.md — Evaluación Técnica y Validaciones en Stellar Testnet

Este documento registra el estado verificado de las integraciones del ecosistema Stellar tras las pruebas empíricas de la Fase 02.

---

## Resumen de estado operativo (`v0.2.0-testnet`)

| Integración | Estado actual | Modo de uso |
| :--- | :--- | :--- |
| **Stellar Testnet + Stellar RPC** | **OPERATIVO** | Simulación, envío y lectura de estado real en `https://soroban-testnet.stellar.org` (Protocolo 30). |
| **USDC Testnet (Clásico + SAC `SEP-41`)** | **OPERATIVO** | Custodia y liquidación real de `USDC` de prueba (`SAC`: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`). |
| **Trustless Work Multi-Release V2 (Beta en Testnet · Híbrido SDK + RPC)** | **OPERATIVO** | Ruta principal en servidor con `@trustless-work/escrow-js` (`https://beta.api.trustlesswork.com`, `X-TW-Platform: trama`, `approveAndReleaseMilestones` en 1 firma y wallet oficial de fee `0.3%`), respaldada por verificación independiente en Soroban RPC (`WASM` `3d924165...`) y enlaces directos a `viewer.trustlesswork.com`. *(Nota de protocolo: V2 es Beta exclusivo de Testnet; en Mainnet la versión vigente es V1).* |
| **Stellar Wallets Kit v2 (`G...`)** | **OPERATIVO** | Conexión y firma no-custodial en cliente detrás de `WalletAuthPort`. |
| **Reflector (`SEP-40` FX Pulse)** | **OPERATIVO (Solo lectura)** | Consulta `simulateTransaction` de `lastprice(Other("CLP"))` para equivalencia referencial `USDC ↔ CLP` sin mutar montos pactados. |
| **Smart Account Kit (`C...` OpenZeppelin)** | **VALIDADO ON-CHAIN / DIFERIDO EN UI** | Probado empíricamente en Testnet como rol y receptor directo sobre el contrato de Trustless Work V2; pospuesto en UI hasta auditoría del SDK. |
| **Gaian (`RampPort`)** | **ABSTRACCIÓN LISTA / EVALUADO** | Sandbox verificado (`200 healthy`); flujo basado en memos Horizon para rieles QR del Sudeste Asiático (requiere llaves HMAC de tenant, sin rieles bancarios chilenos). |

---

## 1. Validación Empírica: Smart Accounts (`C...`) vs. Trustless Work V2

### Diferencia verificada entre Contratos Soroban y API REST
1. **En el contrato inteligente Soroban (`Trustless-Work/trustlesswork-smart-contract-stellar`, rama `multi-release-main-v2`, `WASM` `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`):**
   - Todos los roles (`approvers`, `service_providers`, `release_signers`, `dispute_resolvers`, `admin`, `platform`) y cada `Milestone.receiver` usan `soroban_sdk::Address`.
   - La autorización utiliza `Address::require_auth()` y los pagos invocan `transfer` sobre el contrato `SAC SEP-41` de `USDC`.
   - **Resultado:** una Smart Account `C...` **sí puede participar como rol, firmar `SorobanAuthorizationEntry` (`__check_auth`) y recibir `USDC` directamente sin trustline clásica** cuando se invoca el contrato Soroban directamente vía Stellar RPC con un `G...` externo pagador de comisión.
2. **En la API REST V2 de Trustless Work (`https://beta.api.trustlesswork.com`):**
   - Los endpoints construyen un `TransactionEnvelope` clásico colocando al rol firmante como `sourceAccount` externo (`TOKEN_ACCOUNT_NOT_CLASSIC` si se envía `C...`).
   - El preflight de despliegue/actualización consulta Horizon para exigir trustline clásica en cada `receiver`, devolviendo `422 ESCROW_RECEIVER_TRUSTLINE_MISSING` (`account-missing`) ante direcciones `C...`.

### Prueba real ejecutada en Stellar Testnet (Ledgers `6320660`–`6320669`)
- **Smart Account OpenZeppelin v0.8.0 (`C...`) desplegada:** `CCVO3DQXCNUCXKY2SWNTZTJNHEA5ENNZ7ZSB7HTUJMJKUTAC357KV54X` (`tx`: `a3184fc659007a2971b4c2380452056d50d0c56ccb55cdde8058481e2627daf0`)
- **Escrow Trustless Work Multi-Release V2 desplegado:** `CCW2OWVTAFFIANMEMFGDAPAXLUBDGWUKHGT5VHJL6BTIGVHMITXVPCAU` (`tx`: `505a842aa6d2f564f7e1ab5413708822dd2a1c66f757994a62b966c5dd67cd96`)
- **Inicialización (2 hitos: `0.40 USDC` + `0.60 USDC`, `C...` como `service_provider` y `receiver`):** `575fd909cba0c32df0a66422e06f19a769dbd4e905193af7c7c66ca7338f8e5e`
- **Fondeo `1.00 USDC` envuelto en `FeeBumpTransaction` (`INC-01`):** `4fe0b81949c557890d8eb25d5b828f0eb255393dea16aad2e82092c9caddcdd0`
- **Check-in Hito 0 firmado por Smart Account `C...` (`__check_auth`):** `206a7c093501a535f856cd7573cb46ba2beab404b6d29e22ddda3545eb95d0a6`
- **Aprobación y liberación parcial Hito 0 (`0.3948 USDC` netos recibidos en `C...`):** `59986c17860c7139d364f7a68c8a05eca2aa0f0bc0fa629ad00022cdce170a07` / `47e01e3e54099885c9ede1e05e104f3841a48a0397a0d27a55e26664e67c484b`
- **Evidencia Hito 1 firmada por Smart Account `C...` (`__check_auth`):** `cedac8174674de21af5501c3144c4f6e57c325c2e6c33bafbc972d6c85766948`
- **Aprobación y liberación final Hito 1 (saldo escrow `0 USDC`, total recibido en `C...`: `0.987 USDC`):** `a840595a65a3b1ee42617502494cd4407a02e0b56abd606f963c3844144f6f55` / `f0afbaaaa6cf87976c3153026188bd01d033f8630b66741e8494be4514c00dc1`
- **Controles de seguridad verificados:** rechazo de firmante no autorizado (`Error(Contract, #10)`) y rechazo de liberación duplicada (`Error(Contract, #8)`).

---

## 2. Validación de `INC-01`: `FeeBumpTransaction` e Indexación en Trustless Work

- La inspección del indexador oficial `Trustless-Work/trustlesswork-indexer-go` confirmó que la detección de escrows opera leyendo el stream de ledgers desde Soroban RPC e identificando contratos por su **`WASM hash` aprobado** (`ESCROW_APPROVED_WASM_HASHES`), sin depender de la cuenta envolvente externa ni de haber pasado por `/stellar/send-transaction`.
- La prueba real en Testnet confirmó que envolver `fund_escrow`, `approve_milestones` y `release_funds` dentro de `FeeBumpTransaction` liquida y emite los eventos Soroban esperados (`tw_fund`, `tw_ms_approve`, `tw_release`) sin fricción.

---

## 3. Reflector (`SEP-40`) — Equivalencia Referencial `USDC ↔ CLP`

- **Contrato verificado:** `CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC` (Foreign Exchange Rates Pulse Oracle, base `USD`, `14` decimales, actualización cada 5 min).
- **Prueba real ejecutada:** simulación `lastprice(Other("CLP"))` vía Soroban RPC (`https://soroban-rpc.mainnet.stellar.gateway.fm`), retornando `price = 98748834249` (\~`1.012,67 CLP / USD`).
- **Uso en TRAMA:** integrado en `ReflectorSep40Adapter` (`FxRatePort`) con caché en memoria y degradación grácil (`null` si el RPC externo no responde), exclusivamente para mostrar al usuario la referencia aproximada en pesos chilenos sin modificar los montos en `USDC` del acuerdo.

---

## 4. Gaian — Evaluación de Sandbox e Integración Internacional

- **Estado del Sandbox:** `GET https://sandbox.gaian.network/health` responde `200 OK` (`{"data":{"status":"healthy"}}`).
- **Arquitectura Stellar verificada (`Gaian-Network/gaian-stellar-integration`):**
  1. `POST /quote` parsea un código QR EMVCo/VietQR y fija el monto en `USDC`.
  2. `POST /orders` construye una transacción Stellar hacia una cuenta de depósito compartida de Gaian incluyendo los últimos 12 caracteres hexadecimales de la orden en `MEMO_TEXT` (soportando pago directo en `USDC` o `path_payment_strict_receive` desde `XLM` con tope de slippage del 1%) y `timebounds.maxTime`.
  3. `POST /orders/:id/verify` valida en Horizon monto, activo, emisor, pagador y coincidencia exacta del memo antes de disparar el desembolso fiat por rieles locales del Sudeste Asiático (`VND`, `THB`, `PHP`).
- **Requisitos y limitación para TRAMA:** toda operación autenticada exige credenciales tenant (`GAIAN_API_KEY` + `GAIAN_SECRET_KEY` con firma HMAC-SHA256) y no dispone de rieles bancarios chilenos (`CLP`). Por ello, TRAMA conserva `RampPort` desacoplado sin dependencia obligatoria ni simulación artificial de bancos locales.

---

## 5. Arquitectura Híbrida Oficial: `@trustless-work/escrow-js` + Soroban RPC + Escrow Viewer

1. **Ruta Principal (`@trustless-work/escrow-js` v1.0.0-beta.4 en servidor):**
   - Mantiene `TRUSTLESS_WORK_API_KEY` privada en el entorno de servidor (jamás `NEXT_PUBLIC_*`).
   - Despliega mediante `deployEscrow(..., 'multi-release', { platformId: 'trama', subjectId: slug })` en **1 sola transacción Factory** firmada por el contratante, registrando la atribución del escrow en **Trustless Work BackOffice** (`scope: "mine"`).
   - Construye `fundEscrow`, `changeMilestoneStatus`, `approveMilestones`, `approveAndReleaseMilestones` (1 firma) y `releaseMilestones` inyectando automáticamente la dirección oficial de comisiones de Trustless Work (`0.3%` / `30 bps`), sin utilizar nunca cuentas aleatorias como fallback.
   - Valida de forma estricta la conversión entre porcentaje entero (`TRAMA_PLATFORM_FEE_PERCENT`, parámetro configurable de prueba `0..99`, no definitivo comercialmente) y basis points on-chain (`0..9900`).
2. **Protección anti-duplicados e indexador (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING`):**
   - Cuando `/stellar/send-transaction` retorna `STELLAR_TX_SUBMITTED_INDEXER_LAGGING`, TRAMA reconoce que la transacción **ya fue confirmada en Stellar** y consulta `getTransaction(txHash)` en Soroban RPC en modo solo lectura sin reenviar jamás la operación.
   - Si ocurre un timeout o corte de red durante `sendTransaction`, TRAMA consulta primero `getTransaction(txHash)` en Soroban RPC antes de devolver error, prohibiendo ejecutar automáticamente una segunda escritura paralela en Soroban RPC.
3. **Visibilidad en herramientas oficiales:**
   - **Trustless Work Escrow Viewer (`https://viewer.trustlesswork.com/testnet/v2/<contractId>`):** compatible sin API Key tanto para los escrows previos desplegados directamente sobre el `WASM` `3d924165...` como para los nuevos escrows desplegados vía `@trustless-work/escrow-js`.
   - **Trustless Work BackOffice (`https://backoffice.trustlesswork.com`):** lista bajo `scope: "mine"` todos los escrows desplegados por la ruta principal del SDK oficial con `TRUSTLESS_WORK_API_KEY`.

---

## 6. Fuentes oficiales consultadas

- [Trustless Work Official AI Skill (`Trustless-Work/trustlesswork-skill`)](https://github.com/Trustless-Work/trustlesswork-skill)
- [Trustless Work JS SDK V2 (`@trustless-work/escrow-js`)](https://github.com/Trustless-Work/trustlesswork-sdk-js)
- [Trustless Work Escrow Viewer (`Trustless-Work/trustlesswork-viewer`)](https://github.com/Trustless-Work/trustlesswork-viewer)
- [Trustless Work BackOffice (`Trustless-Work/trustlesswork-backoffice`)](https://github.com/Trustless-Work/trustlesswork-backoffice)

- [Stellar Developer Docs — Smart Wallets](https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets)
- [Stellar Developer Docs — Stellar RPC](https://developers.stellar.org/docs/data/apis/rpc)
- [JavaScript Stellar SDK (`@stellar/stellar-sdk` v17)](https://stellar.github.io/js-stellar-sdk/)
- [Stellar Wallets Kit v2 (`@creit-tech/stellar-wallets-kit`)](https://jsr.io/@creit-tech/stellar-wallets-kit)
- [Smart Account Kit (`stellar/smart-account-kit`)](https://github.com/stellar/smart-account-kit)
- [Trustless Work Documentation](https://docs.trustlesswork.com/)
- [Trustless Work Smart Contracts (`trustlesswork-smart-contract-stellar`)](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar)
- [Trustless Work Official Indexer (`trustlesswork-indexer-go`)](https://github.com/Trustless-Work/trustlesswork-indexer-go)
- [Trustless Work V2 Audit Scripts (`TW-V2-AUDIT-SCRIPTS`)](https://github.com/Trustless-Work/TW-V2-AUDIT-SCRIPTS)
- [Reflector Network Docs](https://reflector.network/docs)
- [Gaian Developer Portal](https://developer.gaian.network) & [Gaian Stellar Integration](https://github.com/Gaian-Network/gaian-stellar-integration)
