# INTEGRATIONS.md — Estado Verificado de Integraciones (`v0.3.6-full-orbit`)

Este documento resume el estado técnico real y los límites honestos de cada integración del ecosistema Stellar en **TRAMA Full Orbit (`v0.3.6-full-orbit`)**.

---

## 1. Matriz de Integraciones y Alcance Real

| Integración | Estado en `v0.3.6-full-orbit` | Detalles verificados y límites honestos |
| :--- | :--- | :--- |
| **Stellar Testnet + Soroban RPC (Protocolo 30)** | **OPERATIVO EN TESTNET** | `https://soroban-testnet.stellar.org` (`Test SDF Network ; September 2015`). `assertTestnetOnlyEnvironment()` bloquea operaciones en Mainnet (`0` TXs Mainnet). |
| **USDC Testnet (`SAC SEP-41`)** | **OPERATIVO EN TESTNET** | Contrato SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`. Custodia y pagos de prueba sin valor monetario real. |
| **Trustless Work Multi-Release V2 + Factory Oficial** | **OPERATIVO EN TESTNET (BETA OFICIAL)** | Despliegue atómico 1-TX vía Factory `CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W` (`tw_new_multi_release_escrow`), WASMs oficiales `e0cfb835...` y `3d924165...`, fee oficial `0.3%` (`GDDL743M...RCYF`), `approve_and_release_milestones`, `dispute_milestone` y `resolve_dispute`. *(Límite honesto: Trustless Work V2 es actualmente Beta exclusivo de Testnet; en Mainnet la versión vigente del protocolo es V1).* |
| **Smart Account Kit (`0.11.1`) + OpenZeppelin Smart Accounts (`v0.8.0`)** | **OPERATIVO EN UI Y ON-CHAIN (`C...`)** | WebAuthn `secp256r1` (`CAP-0051`), WASM fijado `c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1` (contratos Rust `OpenZeppelin/stellar-contracts` v0.8.0 auditados en Stellar Security Portal `report/90` y Certora `report/105`; SDK cliente TypeScript `smart-account-kit` aún sin auditoría pública independiente), verificador `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`, Safe Lazy Deploy (`autoSubmit: false`), reconexión en 1 solo prompt (`fresh: true`) con `verifyWalletBirth` intacto incluso en storage vacío, lectura directa `getLedgerEntries`, Passkey de respaldo y revocación on-chain. |
| **OpenZeppelin Relayer Channels + Failover `Pool A/B/C`** | **OPERATIVO EN TESTNET** | Patrocinio no-custodial `{ func, auth }` con firewall XDR estricto, preflight preventivo de retiros (`GET /api/relayer?action=preflight_usdc_egress`) + revalidación autoritativa en envío firmado (`POST /api/relayer`), vouchers de egreso idempotentes por `tx_hash` para contratante y prestador (`<= 6`), tolerancia dinámica de 3 niveles (`CAP-0062`), failover idempotente `FeeBumpTransaction` y reserva protegida `Pool C` (*Never-Strand-Funded-Escrow*). |
| **Stellar Wallets Kit v2 (`G...`)** | **OPERATIVO EN UI Y ON-CHAIN** | Alternativa secundaria 100% interoperable con Smart Accounts (`C↔C`, `C↔G`, `G↔C`, `G↔G`). |
| **Reflector (`SEP-40` FX Pulse Oracle)** | **OPERATIVO (SOLO LECTURA)** | Contrato `CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`. Consulta en vivo de **8 monedas referenciales** (`CLP, USD, EUR, ARS, BRL, MXN, COP, PEN`) sin alterar jamás los montos fijos en `USDC`. |
| **Koywe Crypto API (`KoyweRampAdapter` tras `RampPort`)** | **ADAPTADOR DESACOPLADO / PENDIENTE SANDBOX** | Arquitectura y mapeo de corredores LatAm (`CLP, ARS, BRL, MXN, COP, PEN ↔ USDC Stellar`) implementados ([`docs/integrations/KOYWE-RAMP-ARCHITECTURE.md`](./integrations/KOYWE-RAMP-ARCHITECTURE.md)); creación de órdenes ejecutables deshabilitada honestamente hasta contar con credenciales Sandbox de partner y puente de conciliación memo para cuentas `C...`. |
| **Gaian (`RampPort`)** | **ALTERNATIVA PRESERVADA** | Abstracción conservada detrás de `RampPort` para rieles QR del Sudeste Asiático. |

---

## 2. Referencias Técnicas Detalladas en este Repositorio

- **Matriz completa de compatibilidad `G↔C` con Trustless Work Multi-Release V2:** [`docs/architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md`](./architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md)
- **Auditoría económica forense Soroban (Testnet medido vs. Mainnet modelado):** [`docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md`](./evidence/TRAMA-SOROBAN-COST-AUDIT.md)
- **Arquitectura desacoplada de conversión fiduciaria con Koywe:** [`docs/integrations/KOYWE-RAMP-ARCHITECTURE.md`](./integrations/KOYWE-RAMP-ARCHITECTURE.md)
- **Gobernanza futura de arbitraje comercial y roadmap post-hackathon:** [`docs/ROADMAP.md`](./ROADMAP.md)
