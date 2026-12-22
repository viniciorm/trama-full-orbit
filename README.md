<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/brand/trama-logo-primary.svg">
    <source media="(prefers-color-scheme: light)" srcset="./public/brand/trama-logo-light.svg">
    <img alt="TRAMA" src="./public/brand/trama-logo-light.svg" width="268" height="70">
  </picture>
</p>

<h3 align="center">Direct Service Agreements, Field Compliance Verification &amp; Milestone-Protected Payments on Stellar</h3>
<p align="center"><strong>Built on Stellar. Designed for everyone.</strong></p>

<p align="center">
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-10b981.svg"></a>
  <a href="https://trama-full-orbit.vercel.app/"><img alt="Network: Stellar Testnet" src="https://img.shields.io/badge/Stellar-Testnet-0f172a.svg"></a>
  <a href="./docs/evidence/OLA-2-USER-FIRST-E2E.md"><img alt="Track: Stellar Hacks Full Orbit" src="https://img.shields.io/badge/Evolution-v0.3.0--full--orbit%20(Wave%202)-6d4aff.svg"></a>
</p>

> **Provenance &amp; Hackathon Baseline Disclosure (`Stellar Hacks: Full Orbit` / Declaración de Baseline y Evolución)**
>
> **TRAMA Full Orbit** (`viniciorm/trama-full-orbit`) is an independent evolution of the original open-source project **[`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar)**, whose frozen baseline submitted to *Build Your Bridge — Stellar Chile* remains 100% preserved and untouched at:
> - **Original Repository:** https://github.com/viniciorm/trama-stellar (`https://trama-stellar.vercel.app/`)
> - **Frozen Baseline Tag:** `v0.2.0-testnet`
> - **Frozen Baseline Commit:** `2fd3b0c36858a22abc80e44d21d60acb4938aeec`
>
> **Specific Delta Developed Exclusively During `Stellar Hacks: Full Orbit` (`feature/full-orbit`, Waves 0–2):**
> 1. **User-First Passkeys &amp; OpenZeppelin Smart Accounts (`C...`):** Integrated `smart-account-kit@0.11.1` + OpenZeppelin `stellar-accounts` v0.8.0 (`WASM c514d35e...`) with browser WebAuthn (`secp256r1`), explicit pre-confirmation financial summaries, multi-device synced Passkeys, backup Passkey registration (`ContextRule 1+`), and on-chain credential revocation — keeping classic wallets (`G...`) via **Stellar Wallets Kit v2** as a secondary Web3 option.
> 2. **Sponsored Gas (`0 XLM` UX) &amp; Non-Custodial Relayer Firewall:** Built `/api/relayer` forwarding `{ func, auth }` to **OpenZeppelin Relayer Channels** (with 4-channel Testnet pool fallback), enforcing strict contract/function allowlists, zero `sorobanCredentialsSourceAccount`, SHA-256 deduplication, and persistent rate limiting so users operate with **`0 XLM`**.
> 3. **Hybrid Trustless Work Multi-Release V2 (`G...` ↔ `C...` Interoperability &amp; Disputes):** Extended `HybridTrustlessWorkAdapter` and `TrustlessWorkV2Adapter` to route `C-address` and mixed `G↔C` agreements directly against the official Trustless Work V2 contract on Soroban RPC (`CAP-0071-02` `sorobanCredentialsAddressV2`), including milestone disputes (`dispute_milestone`), non-custodial arbiter resolution (`resolve_dispute`), and `withdraw_remaining_funds`.
> 4. **Soroban RPC-Verified Smart Account Registry &amp; `SEC-01..SEC-05` Security Hardening:** Eliminated Mercury indexer dependency risks by verifying `CreateContractV2` birth transactions and live `ContextRule` signers directly against Soroban RPC; closed `SEC-01` (`SEP-10` for `G...` + live on-chain WebAuthn P-256 verification for `C...` before agreement acceptance or PIN/QR reveal), `SEC-02` (non-custodial `G...` arbiter), `SEC-03` (DB-backed rate limits), `SEC-04` (strict `tx_hash` validation), and `SEC-05` (Testnet-only isolated treasury).
> 5. **Bidirectional Origination, Mobile/WCAG UX &amp; `KoyweRampAdapter` (`RampPort`):** Enabled photographer/provider-initiated proposals (`/nuevo?role=provider`), fixed `320px–430px` mobile overflow and wallet cancel UX, and prepared `KoyweRampAdapter` behind `RampPort` for `CLP ↔ USDC (Stellar)` corridors.
> - **Full Orbit Technical &amp; On-Chain Evidence:** [`docs/evidence/OLA-2-USER-FIRST-E2E.md`](./docs/evidence/OLA-2-USER-FIRST-E2E.md) · [`docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md`](./docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md) · [`docs/evidence/POC-USER-FIRST-15-STEPS.md`](./docs/evidence/POC-USER-FIRST-15-STEPS.md) · [`docs/evidence/SECURITY-FINDINGS-SEC01-SEC05.md`](./docs/evidence/SECURITY-FINDINGS-SEC01-SEC05.md) · [`docs/evidence/KOYWE-TECHNICAL-RESEARCH.md`](./docs/evidence/KOYWE-TECHNICAL-RESEARCH.md) · [`docs/evidence/WAVE-0-PRESERVATION-EVIDENCE.md`](./docs/evidence/WAVE-0-PRESERVATION-EVIDENCE.md)

<p align="center">
  <a href="https://trama-stellar.vercel.app/"><strong>Live Public Demo (Stellar Testnet)</strong></a> ·
  <a href="https://youtu.be/DtUXC-0QxhE"><strong>Official Demo Video (English Subtitles)</strong></a> ·
  <a href="./docs/evidence/README.md"><strong>On-Chain Evidence Dossier</strong></a>
</p>

---

## Overview (English Summary)

**TRAMA** is an independent, mobile-first platform built natively on **Stellar** that brings structure, field verification, and non-custodial milestone payments to independent service contracting — starting with live events and creative production (photographers, videographers, audio/lighting engineers, artists, and field staff).

Instead of informal chat threads, risky upfront advances, or 30–90 day payment delays, TRAMA enables any organizer and service professional to:

1. **Create a Shareable Smart Brief in Seconds:** Define clear deliverables, two milestone amounts in fixed **`USDC`** (`SAC SEP-41`), and view a live read-only **`USD/CLP`** local currency reference powered by **Reflector (`SEP-40`)** without altering agreed `USDC` amounts.
2. **Lock Funds Non-Custodially via Trustless Work:** Deploy and fund an official **Trustless Work Multi-Release V2 (Beta on Stellar Testnet)** escrow contract through `@trustless-work/escrow-js` (`X-TW-Platform: trama`), backed by independent **Soroban RPC** state verification and cryptographic XDR validation.
3. **Verify Real-World Compliance with Zero PII On-Chain:** Validate on-site arrival via an `AES-256-GCM` encrypted **QR / PIN check-in** (Milestone 1) and anchor digital deliverables with salted **`SHA-256` commitments** (Milestone 2) — never exposing personal data or private files on the blockchain.
4. **Approve & Release in a Single Signature:** Sign client-side via **Stellar Wallets Kit v2** (`approveAndReleaseMilestones`) and retain permanent, auditable receipts in PostgreSQL linked directly to **Trustless Work Escrow Viewer** and **Stellar Expert**.

### Quick Access Links

- **Live Public Application (Stellar Testnet):** https://trama-stellar.vercel.app/
- **Official Product Video (with English Subtitles):** https://youtu.be/DtUXC-0QxhE
- **Verifiable On-Chain Evidence Dossier (Contracts, Full TX Hashes & BackOffice Attribution):** [docs/evidence/README.md](./docs/evidence/README.md)
- **No-Wallet Read-Only Public Demonstrations:**
  - **Active Custody (`0.65 USDC` locked · Milestone 1 released):** https://trama-stellar.vercel.app/acuerdos/feria-diseno-barrio-italia-1a0314 ([Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB))
  - **100% Completed & Settled Agreement (`1.00 USDC`):** https://trama-stellar.vercel.app/acuerdos/encuentro-escenico-gam-a1f8de ([Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ))
  - **Official Demo Video Agreement (`1.00 USDC` settled via 1-signature flows):** https://trama-stellar.vercel.app/acuerdos/encuentro-cultural-parque-fo-a65801 ([Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY))

---

## Descripción en Español

**TRAMA** es una plataforma independiente de contratación directa, verificación de cumplimiento en terreno y pagos protegidos por hitos sobre **Stellar**.

Permite que personas y organizaciones que contratan o prestan servicios profesionales formalicen acuerdos claros en segundos, los compartan mediante un enlace único, resguarden el presupuesto en custodia programable (`USDC`) con equivalencia referencial en pesos chilenos (`CLP`), validen hitos presenciales y entregas digitales sin exponer datos personales en blockchain, y liberen cada pago en **una sola firma** con comprobantes auditables.

> **Dossier destacado de evidencias verificables:** Consulta todos los contratos Soroban, hashes completos de transacciones en Stellar Testnet, enlaces al visor oficial de Trustless Work, evidencia sanitizada de BackOffice (`scope: mine`) y resultados de pruebas en **[`docs/evidence/README.md`](./docs/evidence/README.md)**.

- **Demo pública (Stellar Testnet):** https://trama-stellar.vercel.app/
- **Video oficial (con subtítulos en inglés):** https://youtu.be/DtUXC-0QxhE

---

## Dos experiencias públicas de demostración

### Experiencia A — Demostraciones públicas sin necesidad de conectar wallet (Solo lectura)

Cualquier visitante puede recorrer acuerdos reales ejecutados en **Stellar Testnet** mediante el SDK oficial `@trustless-work/escrow-js`, protegidos contra modificaciones desde sesiones anónimas:

1. **Fondos activos en custodia (`0.65 USDC` en contrato, `0.35 USDC` liberados):**
   - Acceso directo: https://trama-stellar.vercel.app/acuerdos/feria-diseno-barrio-italia-1a0314
   - Auditoría externa: [Trustless Work Viewer (`CAAFJQ...PFLUB`)](https://viewer.trustlesswork.com/testnet/v2/CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB)
2. **Acuerdo 100% completado y liquidado (`1.00 USDC` en 2 hitos):**
   - Acceso directo: https://trama-stellar.vercel.app/acuerdos/encuentro-escenico-gam-a1f8de
   - Auditoría externa: [Trustless Work Viewer (`CBMK3O...L74KQ`)](https://viewer.trustlesswork.com/testnet/v2/CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ)
3. **Acuerdo real utilizado en el video demostrativo (`1.00 USDC` con doble aprobación y liberación en 1 firma):**
   - Acceso directo: https://trama-stellar.vercel.app/acuerdos/encuentro-cultural-parque-fo-a65801
   - Auditoría externa: [Trustless Work Viewer (`CABRFQ...HXNPY`)](https://viewer.trustlesswork.com/testnet/v2/CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY)
4. **Acuerdo en etapa previa a aceptación (`1.00 USDC`):**
   - Acceso directo: https://trama-stellar.vercel.app/acuerdos/gala-anual-teatro-municipal-6bfe60

### Experiencia B — Flujo interactivo con tu propia wallet en Stellar Testnet

1. Ingresa a https://trama-stellar.vercel.app/ y conecta una billetera compatible mediante **Stellar Wallets Kit v2** (Freighter/Varial, Albedo, xBull, LOBSTR, Rabet o Hana configurada en red **Testnet**).
2. Utiliza el asistente integrado en 1 clic para activar la cuenta en Testnet, abrir trustline y obtener **`+5.00 USDC` de prueba gratuitos**.
3. Crea un acuerdo en https://trama-stellar.vercel.app/nuevo, abre el enlace compartible desde una segunda sesión independiente para aceptar como prestador, fondea la custodia, valida el Check-in presencial (PIN/QR), sella la entrega `SHA-256` y aprueba + libera cada pago en **una sola firma**.

---

## Integraciones implementadas y arquitectura híbrida

| Integración / Componente | Estado actual | Detalle técnico verificado |
| :--- | :--- | :--- |
| **Trustless Work Multi-Release V2 (`EscrowPort` híbrido)** | **Operativo (Beta en Stellar Testnet)** | Ruta principal en servidor con `@trustless-work/escrow-js` (`1.0.0-beta.4`, `X-TW-Platform: trama`), despliegue Factory atribuido en **BackOffice (`scope: mine`)**, aprobación y liberación combinada en **1 firma** (`approveAndReleaseMilestones`), destinatario oficial del `0.3%` del protocolo (`GDDL74...RCYF`, sin cuentas aleatorias) y enlaces directos a `viewer.trustlesswork.com`. |
| **Stellar Testnet + Soroban RPC** | **Operativo** | Verificación independiente on-chain (`get_escrow` y balance SAC `USDC`) contra `https://soroban-testnet.stellar.org`, firewall criptográfico de XDR firmado, protección contra escrituras duplicadas ante lag del indexador (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING`) y patrocinio opcional `FeeBumpTransaction`. |
| **`USDC` Testnet (`SAC SEP-41` + clásico)** | **Operativo** | Custodia y liquidación real sobre el contrato SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (emisor Testnet `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`). |
| **Stellar Wallets Kit v2 (`WalletAuthPort`)** | **Operativo** | Conexión y firma estrictamente del lado cliente (`G...`) sin custodia ni tránsito de llaves secretas `S...` por el servidor. |
| **Reflector (`SEP-40` — `FxRatePort`)** | **Operativo (Solo lectura)** | Consulta en vivo sin costo de gas (`lastprice(Other("CLP"))`) sobre el oráculo FX Pulse `CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC` para mostrar equivalencia referencial `USDC ↔ CLP` sin alterar montos pactados. |
| **Persistencia y privacidad (PostgreSQL + Drizzle)** | **Operativo** | Cero PII on-chain (solo compromisos `SHA-256` con sal), credenciales PIN/QR cifradas en reposo (`AES-256-GCM`), límites de tasa (`HTTP 429`) y persistencia inmediata de recibos (`escrow_transactions`) para superar la retención de ~7 días de Stellar RPC. |
| **Passkeys, Smart Account Kit (`C...`) &amp; Relayer (`0 XLM`)** | **Operativo en Full Orbit (Ola 2)** | `PasskeySmartAccountAdapter` (`smart-account-kit@0.11.1`, OpenZeppelin `stellar-accounts` v0.8.0) + `CompositeWalletAuthAdapter`, firewall no custodial `/api/relayer` con **OpenZeppelin Relayer Channels**, registro auxiliar verificado contra Soroban RPC (`CreateContractV2` + `ContextRule` en vivo), respaldo `Rule 1` + revocación, e interoperabilidad completa `C↔C`, `G↔C`, `C↔G` y `G↔G` sobre Trustless Work V2. `KoyweRampAdapter` (`CLP ↔ USDC`) preparado detrás de `RampPort` (pendiente credenciales Sandbox). |

---

## Instalación y ejecución local

### Requisitos
- **Node.js 22.12+** y **pnpm 10+**
- **Docker** (PostgreSQL 16 local en puerto `5434`) o una instancia PostgreSQL compatible

### Pasos
```bash
# 1. Crear archivo local de variables de entorno (excluido de Git)
cp .env.example .env
# Configura TRUSTLESS_WORK_API_KEY en .env (solo servidor, jamás NEXT_PUBLIC_*)

# 2. Levantar PostgreSQL 16 local
docker compose up -d

# 3. Instalar dependencias y sincronizar esquema Drizzle
pnpm install
pnpm db:push

# 4. Cargar acuerdos reales de demostración (solo lectura) en PostgreSQL
pnpm db:seed-showcase

# 5. Iniciar aplicación en http://localhost:3000
pnpm dev
```

---

## Verificación de calidad y pruebas

```bash
# Verificación estricta de tipos TypeScript
pnpm typecheck

# Suite automatizada unitaria e integración PostgreSQL (Vitest)
pnpm test

# Compilación productiva Next.js 15
pnpm build

# Flujo E2E real con 2 sesiones en Stellar Testnet vía @trustless-work/escrow-js + BackOffice
pnpm verify:sdk-testnet

# Auditoría E2E de 2 sesiones independientes, seguridad y límites de tasa contra la URL pública
pnpm verify:public-url
```

---

## Limitaciones actuales (`v0.2.0-testnet`)

- **Red exclusiva de pruebas:** TRAMA opera actualmente de forma exclusiva sobre **Stellar Testnet** utilizando `USDC` de prueba sin valor comercial.
- **Versión Beta V2 del protocolo en Testnet:** la integración principal utiliza **Trustless Work Multi-Release V2 (Beta)**, desplegada únicamente en Stellar Testnet (en Stellar Mainnet la versión productiva vigente del protocolo es V1, aislada detrás de `EscrowPort`).
- **Comisión de plataforma solo referencial:** `TRAMA_PLATFORM_FEE_PERCENT` (`1%` = `100 bps` por defecto, configurable desde `0%`) es un parámetro técnico de prueba y no constituye una tarifa comercial definitiva.
- **Retención de eventos en Soroban RPC (~7 días):** mitigada persistiendo cada recibo confirmado (`tx_hash`, `ledger`, `contract_id`, firmante y sellos `SHA-256`) en PostgreSQL (`escrow_transactions`).
- **Módulos pospuestos por diseño:** rampas fiduciarias bancarias locales (`RampPort` / anchors `SEP-24`), Smart Accounts con passkeys (`C...`) en interfaz de usuario, arbitraje multisig externo, automatización asíncrona de SLA y marketplace abierto corresponden a las siguientes etapas de evolución.

---

## Documentación técnica del repositorio

- **[docs/evidence/README.md](./docs/evidence/README.md)** — **Dossier de evidencias:** capturas, contratos Soroban, hashes completos de transacciones (incluido el acuerdo del video oficial), BackOffice `scope: mine` y resultados de pruebas.
- [AGENTS.md](./AGENTS.md) — Guía de ingeniería, reglas de seguridad y hallazgos verificados en Stellar Testnet.
- [docs/PRODUCT.md](./docs/PRODUCT.md) — Visión de producto, flujo operativo y priorización (`P0` / `P1` / `P2`).
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Arquitectura modular hexagonal, esquema de datos y seguridad transaccional.
- [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) — Validaciones técnicas empíricas en el ecosistema Stellar.
- [docs/DECISIONS.md](./docs/DECISIONS.md) — Registro de decisiones arquitectónicas (`ADR-001` a `ADR-007`).
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Hoja de ruta evolutiva por etapas.

---

## License / Licencia

Distributed under the **MIT License** (`Copyright (c) 2026 Marcos Vinicio Reyes`). See [`LICENSE`](./LICENSE) for full terms.

Distribuido bajo la **Licencia MIT** (`Copyright (c) 2026 Marcos Vinicio Reyes`). Consulta el archivo [`LICENSE`](./LICENSE) para revisar el texto íntegro.
