<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/brand/trama-logo-primary.svg">
    <source media="(prefers-color-scheme: light)" srcset="./public/brand/trama-logo-light.svg">
    <img alt="TRAMA" src="./public/brand/trama-logo-light.svg" width="268" height="70">
  </picture>
</p>

<h3 align="center">TRAMA — Trust in Every Milestone.</h3>
<p align="center"><strong>Your work matters. So does your money. · Built on Stellar. Designed for everyone.</strong></p>

<p align="center">
  <a href="https://trama-full-orbit.vercel.app/"><img alt="Live App: trama-full-orbit.vercel.app" src="https://img.shields.io/badge/Live%20App-trama--full--orbit.vercel.app-047857.svg"></a>
  <a href="https://drive.google.com/drive/folders/1pzME306q8Kp7VH17LsKBRElQXNGNzdVm"><img alt="Judge Review Pack: Google Drive" src="https://img.shields.io/badge/Judge%20Review%20Pack-Google%20Drive-6d4aff.svg"></a>
  <a href="./docs/evidence/README.md"><img alt="Tests: 95 Passed (22 Suites)" src="https://img.shields.io/badge/Tests-95%20Passed%20(22%20Suites)-059669.svg"></a>
  <a href="https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.6-full-orbit"><img alt="Release: v0.3.6-full-orbit" src="https://img.shields.io/badge/Release-v0.3.6--full--orbit-0f172a.svg"></a>
  <a href="https://stellar.expert/explorer/testnet"><img alt="Network: Stellar Testnet" src="https://img.shields.io/badge/Stellar-Testnet-1e293b.svg"></a>
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-10b981.svg"></a>
</p>

<p align="center">
  <a href="https://trama-full-orbit.vercel.app/"><strong>Live App</strong></a> ·
  <a href="https://youtu.be/NnNQRZPsFJM"><strong>Demo Video (1:56 EN)</strong></a> ·
  <a href="https://drive.google.com/drive/folders/1pzME306q8Kp7VH17LsKBRElQXNGNzdVm"><strong>Judge Review Pack</strong></a> ·
  <a href="./docs/EVALUATION-GUIDE-3-MIN.md"><strong>3-Min Evaluator Guide</strong></a> ·
  <a href="https://trama-full-orbit.vercel.app/?view=advanced"><strong>Technical Mode (<code>?view=advanced</code>)</strong></a>
</p>

<p align="center">
  <a href="./docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="./docs/PRODUCT.md">Product</a> ·
  <a href="./docs/ROADMAP.md">Roadmap</a> ·
  <a href="./docs/evidence/README.md">Evidence</a> ·
  <a href="./docs/security/WAVE-1-SECURITY-CLOSURE.md">Security</a> ·
  <a href="./CHANGELOG.md">Changelog</a> ·
  <a href="./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md">Soroban Cost Audit</a> ·
  <a href="./docs/architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md">Trustless Work V2 Matrix</a>
</p>

<p align="center">
  <a href="https://trama-full-orbit.vercel.app/">
    <img alt="TRAMA Desktop and Mobile Experience — Human-First Landing, Audit/Web3 Mode, Mobile Passkey Onboarding & 3-Role Guided Demo" src="./docs/assets/trama-desktop-mobile-showcase.png" width="100%">
  </a>
</p>

---

## What is TRAMA?

Independent professionals need confidence that they will get paid. Clients need confidence that the work they hire will be delivered. TRAMA helps both sides agree on the work, protect payments and release funds as milestones are accepted, without requiring blockchain knowledge.

1. The client or provider creates a service agreement with a scope, deadlines and payment milestones.
2. The other party accepts through a shared link, using a device Passkey or an existing Stellar wallet.
3. The client funds the official Trustless Work escrow in test USDC.
4. The provider registers a check-in or delivery evidence; the client reviews and approves the milestone.
5. The parties can consult the payment receipts and export a digital settlement certificate. A designated arbitrator may resolve disputes under the agreement's configured rules.

**Try TRAMA:** [Live App](https://trama-full-orbit.vercel.app/) · [Technical Mode (`Audit · Web3`)](https://trama-full-orbit.vercel.app/?view=advanced) · [Watch the 1:56 English walkthrough](https://youtu.be/NnNQRZPsFJM) · [Judge Review Pack (Drive)](https://drive.google.com/drive/folders/1pzME306q8Kp7VH17LsKBRElQXNGNzdVm) · [3-minute evaluator guide](./docs/EVALUATION-GUIDE-3-MIN.md).

The video is an edited recording of the developer's actual desktop/mobile Testnet walkthrough, not a simulated UI or an independent external user study. It shows a photographer and organizer settling two payment milestones (0.40 and 0.60 test USDC), the resulting certificate and Trustless Work Viewer. Internal pages (`/nuevo` and `/acuerdos/[slug]`) preserve full layout continuity with the recorded walkthrough; the active published release is [v0.3.6-full-orbit](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.6-full-orbit) (with [v0.3.5-full-orbit](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.5-full-orbit) and [v0.3.4-full-orbit](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.4-full-orbit) preserved intact as instant rollback releases; see [`CHANGELOG.md`](./CHANGELOG.md)).

## Provenance & Hackathon Baseline Disclosure (`Stellar Hacks: Full Orbit`)

> **Transparent Baseline & Evolution Declaration (English / Español)**
>
> **TRAMA Full Orbit (release `v0.3.6-full-orbit`)** is an independent architectural and product evolution of our own earlier open-source regional MVP **[`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar)**, whose frozen submission to *Build Your Bridge — Stellar Chile* remains **100% preserved and untouched** (separate repository, separate Vercel deployment, separate Neon PostgreSQL database, and unaltered historical evidence):
> - **Original Frozen Baseline Repository & Deployment:** [`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar) · https://trama-stellar.vercel.app/
> - **Frozen Baseline Tag & Commit:** `v0.2.0-testnet` · `2fd3b0c36858a22abc80e44d21d60acb4938aeec`
> - **Full Orbit Independent Repository & Live App:** [`viniciorm/trama-full-orbit`](https://github.com/viniciorm/trama-full-orbit) · https://trama-full-orbit.vercel.app/
>
> **What Existed in Baseline `v0.2.0-testnet`:**
> - Classic `G...` browser wallets only (`Stellar Wallets Kit v2`), requiring extension installation and manual `XLM`.
> - Fixed 2-milestone event form in Spanish only (`CLP` reference only), client-originated only, REST-only escrow flow (`1%` technical test fee parameter).
>
> **What Was Engineered Specifically During *Stellar Hacks: Full Orbit* (`v0.2.0-testnet` → `v0.3.6-full-orbit`):**
> 1. **WebAuthn Passkeys & OpenZeppelin Smart Accounts (`C...`):** `PasskeySmartAccountAdapter` (`smart-account-kit@0.11.1`, OpenZeppelin `stellar-accounts` v0.8.0 `secp256r1` `CAP-0051`), **Safe Lazy Deploy** (`0` on-chain txs at signup), direct Soroban RPC `getLedgerEntries` provenance & live `ContextRule` verification, multi-device recovery, backup Passkey registration, and on-chain credential revocation.
> 2. **Sponsored Gas (`0 XLM` UX), Dynamic 3-Level Fee Tolerance & `Pool A/B/C` Protection:** Non-custodial `/api/relayer` firewall integrated with **OpenZeppelin Relayer Channels** + deterministic `FeeBump` failover, Protocol 30 (`CAP-0062`) dynamic rent-floor calibration, and `Pool C` *Never-Strand-Funded-Escrow* exit-gas reservations.
> 3. **Official Trustless Work V2 1-Tx Factory, Full `G↔C` Interoperability & Arbitral Resolution:** Atomic 1-transaction escrow deployment via the official TW V2 Factory (`tw_new_multi_release_escrow`), direct Soroban RPC `CAP-0071-02` `C-address` authorizations (`C↔C`, `C↔G`, `G↔C`, `G↔G`), 1-signature `approve_and_release_milestones`, milestone disputes (`dispute_milestone`), and non-custodial arbiter resolution (`resolve_dispute`: 100% refund, 100% payout, or stroop-exact partial split).
> 4. **Multi-Sector Product Engine, 3-Role Guided Demo & Verifiable Settlement Certificates:** Bidirectional origination (provider or client), **1-Click Guided Evaluator Demo with 3 isolated per-session roles (`Client`, `Provider`, `Arbitrator`)**, **6 Smart Brief Templates** on a single `2..5` milestone engine, full **English & Spanish (`ES/EN`)** localization, **8 live Reflector (`SEP-40`) reference currencies**, bilateral off-chain deadline extensions, `0%` TRAMA default fee reconciliation, **printable (`PDF`) & downloadable (`JSON`) Zero-PII Fulfillment & Settlement Certificates**, and decoupled **`KoyweRampAdapter` (`RampPort`)** architecture (executable fiat settlement is not active).
> 5. **Final stabilization (`v0.3.1`–`v0.3.6`) — User-First Access & Operation Polish:** valid sample deliverable previews and private URL access; Base64URL handling; renewal of expired lazy-deploy authorization and 1-prompt existing-Passkey reconnection across empty local storage with full `verifyWalletBirth` & live `ContextRule` checks; lifecycle-aware UI and server restrictions; **Progressive Disclosure (`Simple Mode` default + `Audit · Web3` Mode via selector and `?view=advanced`)**; **WCAG 2.1 AA contrast & keyboard-accessible modals**; **external Passkey `C...` dispute arbiters (`D4`)**; `/api/relayer` caller-context isolation; **removal of redundant `0 USDC` Pre-Sign modals on check-in/evidence (`-33%` measured Guided Demo modals) while keeping full cryptographic `require_auth()` signatures**; **explicit disputed `USDC` amount in dispute modals**; **1-click Copy Account Address**; **mandatory pre-sign financial summary, sponsorship preflight (`0` wasted WebAuthn prompts) & idempotent client leftover + provider gasless `USDC` withdrawals**; fee-regime clarity (`0%` TRAMA fee on new Full Orbit operations vs. preserved `1%` historical Stellar Chile baseline records); and human-first hybrid editorial brand landing (*"Building trust between people who work together."* — **Built on Stellar. Designed for everyone.**).

*(Resumen en español: TRAMA es una plataforma no custodial y User-First sobre Stellar para formalizar acuerdos de servicios, verificar cumplimiento presencial o digital sin exponer datos personales on-chain, liberar pagos protegidos por hitos en `USDC` firmando con Passkeys sin exigir extensiones ni `XLM`, y emitir comprobantes digitales verificables de liquidación).*

---

## Table of Contents

1. [The Problem & Market Fit](#1-the-problem--market-fit)
2. [Supported Use Cases & Smart Brief Templates](#2-supported-use-cases--smart-brief-templates)
3. [System Architecture](#3-system-architecture)
4. [Why Stellar & Why Trustless Work](#4-why-stellar--why-trustless-work)
5. [User-First Account Abstraction: Smart Accounts, Passkeys & Safe Lazy Deploy](#5-user-first-account-abstraction-smart-accounts-passkeys--safe-lazy-deploy)
6. [Gas Sponsorship, Official V2 Factory & `G↔C` Interoperability](#6-gas-sponsorship-official-v2-factory--gc-interoperability)
7. [Verifiable Zero-PII Evidences & Digital Settlement Certificates](#7-verifiable-zero-pii-evidences--digital-settlement-certificates)
8. [Internationalization (`ES/EN`), Reflector (`SEP-40`) & Koywe (`RampPort`)](#8-internationalization-esen-reflector-sep-40--koywe-rampport)
9. [Economic Sustainability (Measured Testnet vs. Modeled Mainnet)](#9-economic-sustainability-measured-testnet-vs-modeled-mainnet)
10. [Verification Taxonomy & Honest Limitations](#10-verification-taxonomy--honest-limitations)
11. [3-Minute Evaluation Guide & Verifiable Testnet Artifacts](#11-3-minute-evaluation-guide--verifiable-testnet-artifacts)
12. [Local Installation (Clean Clone) & Quality Suite](#12-local-installation-clean-clone--quality-suite)

---

## 1. The Problem & Market Fit

### The Bilateral Trust Gap in Independent Services
Independent professionals, creative crews, and cultural producers across Latin America and global markets lose deals and income every day to an asymmetric trust gap:
- **Clients** hesitate to wire 50% upfront over informal WhatsApp/email threads with no guarantee of attendance or delivery.
- **Service Providers** routinely endure 30–90 day payment delays, informal scope disputes, or non-payment after delivering their work.

### Why Current Alternatives Fall Short
| Alternative | Where It Fails |
| :--- | :--- |
| **Chat + Bank Wire** | Zero escrow protection against no-shows or ghosting; unstructured delivery proof; high cross-border friction. |
| **Closed Marketplaces (Upwork / Fiverr / Deel)** | Charge `10%–20%` fees or heavy enterprise overhead; misaligned when the professional already brings their own client (*Bring-Your-Own-Counterparty*). |
| **Traditional Web3 Escrows** | Require browser wallet extensions, 24-word seed phrases, exchange KYC just to buy `XLM` gas, and raw cryptographic prompts—blocking non-crypto users at step one. |

### Initial Target Segments (*Beachhead*) & Differentiation
1. **Primary Beachhead — Event Photography, Audiovisual Production & Cultural Services:** Independent photographers, videographers, live sound/lighting engineers, boutique agencies, festivals, and cultural venues contracting services between `\$100` and `\$2,500 USD`.
2. **Independent Professionals & Technical Contractors:** Freelance software developers, designers, on-site technical specialists, and custom workshops using the same milestone engine.
3. **Potential Future Ecosystem Integrations (Roadmap Use Case):** Headless milestone contracting and verifiable payout infrastructure for third-party cultural and ticketing platforms such as **CulturaGO** *(potential future integration case—not an active operational integration today)*.

**TRAMA's Differentiation:** Direct shareable agreement links (*no cold-start marketplace required*) + biometric **Passkey onboarding (`0 XLM`, Safe Lazy Deploy)** + progressive disclosure (**Simple Mode** by default, **`?view=advanced` Audit Mode** on demand) + hybrid field/digital verification (**encrypted PIN/QR + `SHA-256` with zero PII on-chain**) + non-custodial **`USDC`** settlement on official **Trustless Work Multi-Release V2** contracts + instant **PDF/JSON Digital Settlement Certificates**.

### 90-Day Pilot Strategy & Commercial Model *(Explicit Hypotheses Pending Validation)*
> **Transparency Note:** In `v0.3.6-full-orbit`, TRAMA operates strictly on **Stellar Testnet** with **`0%` TRAMA platform fee** (only the official `0.3%` Trustless Work protocol fee applies). Both the pilot design and commercial take-rate below are **working hypotheses pending real-world market and legal validation**:
- **90-Day Pilot Hypothesis:** Closed validation cohort with **15–25 event producers, audiovisual studios, and independent photographers** in Chile/LatAm once Trustless Work V2 (or V1 Mainnet adapter), Koywe fiat corridors, and pre-accepted third-party dispute mediation terms are production-ready.
- **Economic Model Hypothesis:** A future transactional fee of **`0.75% – 1.50%`** per settled agreement (or B2B multi-crew SaaS tier for production houses). Because modeled Mainnet Soroban gas costs `~\$0.0041–\$0.0056 USD` per 2-milestone Passkey agreement ([`TRAMA-SOROBAN-COST-AUDIT.md`](./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md)), sponsoring user network gas represents **`< 1.5%` of gross platform revenue** even on a small `\$50 USD` agreement—keeping Koywe fiat conversion spreads and future Mainnet relayer SaaS plans explicitly separate.

---

## 2. Supported Use Cases & Smart Brief Templates

All workflows run on **one unified, non-duplicated `2..5` milestone agreement engine** ([`src/core/domain/smart-brief-templates.ts`](./src/core/domain/smart-brief-templates.ts)):

| Template | Priority | Default Milestone Structure (`100%` Exact Sum) | Verification Mechanics |
| :--- | :---: | :--- | :--- |
| **Event Photography** | **P0 / P1** | M1 (`40%`): On-site arrival · M2 (`60%`): Edited high-res gallery | Encrypted 6-digit **PIN / QR check-in** + salted **`SHA-256`** delivery seal |
| **Software Development** | **P1** | M1 (`30%`): Prototype & architecture · M2 (`40%`): Core MVP · M3 (`30%`): Handover | Salted **`SHA-256`** repo/deployment commitments across 3 releases |
| **Technical & Home Services** | **P1** | M1 (`25%`): Diagnostic visit · M2 (`50%`): Execution · M3 (`25%`): Client sign-off | On-site **PIN / QR check-in** + **`SHA-256`** work report + **PIN / QR** sign-off |
| **Audiovisual Production** | Extended | M1 (`35%`): On-location filming · M2 (`35%`): Rough cut · M3 (`30%`): Final 4K master | On-site **PIN / QR check-in** + two-stage **`SHA-256`** cut & master seals |
| **Custom Manufacturing** | Extended | M1 (`40%`): Sample/CAD · M2 (`35%`): Batch build · M3 (`25%`): Delivery sign-off | Two-stage **`SHA-256`** fabrication proofs + **PIN / QR** physical handover |
| **Custom / Open Agreement** | Extended | Configurable `2..5` milestones summing strictly to `100%` | Per-milestone selectable **PIN / QR** or **`SHA-256`** verification |

---

## 3. System Architecture

TRAMA enforces a clean **Hexagonal (Ports & Adapters)** architecture in Next.js 15 + TypeScript + Drizzle/PostgreSQL:

```mermaid
flowchart TD
  UI["Mobile-First Next.js 15 UI (ES/EN + 8 Currencies)\n3-Role Guided Demo · Smart Briefs · Pre-Sign Modal · PDF/JSON Certificate"]
  Core["Core Domain & AgreementService\nState Machine · Fee Reconciliation (0.3% TW / 0% TRAMA) · Zero-PII Hashing"]

  UI --> Core
  Core --> WPort["WalletAuthPort"]
  Core --> EPort["EscrowPort"]
  Core --> FPort["FxRatePort"]
  Core --> RPort["RampPort"]

  WPort --> Passkey["PasskeySmartAccountAdapter\nsmart-account-kit v0.11.1 · OZ stellar-accounts v0.8.0 (C...)"]
  WPort --> SWK["StellarWalletsKitV2Adapter\nClassic Wallets (G...)"]
  WPort --> Sbx["TestnetSandboxWalletAdapter\nIsolated 3-Role Guided Demo (Client/Provider/Arbitrator)"]

  EPort --> Hybrid["HybridTrustlessWorkV2Adapter"]
  Hybrid --> TWSdk["@trustless-work/escrow-js REST V2\n(Pure G... fast-path)"]
  Hybrid --> DirectRPC["Direct Soroban RPC + Relayer Firewall\nOfficial TW Factory V2 & Multi-Release WASM"]

  DirectRPC --> Relayer["OpenZeppelin Relayer Channels\n+ Pool A/B/C Guard & Dynamic FeeBump Failover"]
  FPort --> Reflector["Reflector SEP-40 Oracle\n8 Live FX Pairs on Soroban"]
  RPort --> Koywe["KoyweRampAdapter\nLatAm Fiat Rails (Decoupled)"]
```

- **PostgreSQL as Auxiliary Metadata & Permanent Receipt Ledger:** Soroban RPC retains `getTransaction` / `getEvents` for ~7 days. TRAMA persists every confirmed `tx_hash`, `ledger`, `contract_id`, signer, and `SHA-256` commitment immediately in `escrow_transactions` while verifying Smart Account ownership directly against Soroban RPC ledger entries (`getLedgerEntries`)—never trusting off-chain DB rows as financial authority.

---

## 4. Why Stellar & Why Trustless Work

- **Why Stellar & Soroban:** Native `secp256r1` (WebAuthn P-256) signature verification (`CAP-0051`), deterministic sub-cent Mainnet execution fees, ~5-second finality, first-class **`USDC` (`SAC SEP-41`)** liquidity, native `CAP-0071-02` contract-address authorization (`C...` accounts acting as first-class signers and `USDC` holders without classic trustlines), and on-chain **`SEP-40` (Reflector)** FX feeds.
- **Why Official Trustless Work Multi-Release V2:** Rather than writing a custom unverified escrow contract, TRAMA builds on the official **Trustless Work Multi-Release V2** smart contract on Stellar Testnet (official Factory `CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W`; official V2 WASMs `e0cfb835862c4bef48e4f308b08d2a4b2fcd163a4ceb6c6e692b9afa604a65bf` and `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`), inheriting `0.3%` (`30 bps`) protocol fee routing (`GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF`), native `approve_and_release_milestones`, `dispute_milestone` / `resolve_dispute`, and external auditability on **Trustless Work Escrow Viewer**.

---

## 5. User-First Account Abstraction: Smart Accounts, Passkeys & Safe Lazy Deploy

1. **Native WebAuthn (`secp256r1`) Smart Accounts (`C...`):** Powered by `smart-account-kit@0.11.1`, OpenZeppelin `stellar-accounts` v0.8.0 (`WASM c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1`), and the official Testnet WebAuthn Verifier (`CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`). Every financial transition requires an explicit `SorobanAuthorizationEntry` signed by the user's Passkey—never a mere session cookie.
2. **Safe Lazy Deploy (`autoSubmit: false`):** Registering a Passkey, exploring TRAMA, drafting proposals, and sharing invite links execute **`0` on-chain transactions**. The deterministic `C...` address is cryptographically bound (`salt == SHA-256(credentialId)`), preventing front-running or hijacking, and is deployed Just-In-Time only after real `USDC` backing and `Pool C` reserves are verified.
3. **Multi-Device Recovery, Backup Passkeys & Revocation:** Users can sign in on a second device via synced Passkeys, register a backup Passkey (`ContextRule 1+`), and revoke credentials on-chain—verified via `2` lightweight `getLedgerEntries` RPC reads (`0` redundant WASM simulations).

---

## 6. Gas Sponsorship, Official V2 Factory & `G↔C` Interoperability

- **1-Transaction Official TW V2 Factory Deployment (`tw_new_multi_release_escrow`):** Deploys and initializes the escrow atomically in a single transaction, preventing uninitialized orphan contracts.
- **1-Signature Approve & Release (`approve_and_release_milestones`):** Approves verified evidence and releases milestone funds in a single signature (with explicit Pre-Sign modal disclosure that funds move immediately).
- **Non-Custodial Gas Sponsorship (`/api/relayer` + `Pool A/B/C` + 3-Level Dynamic Fee Tolerance):**
  - Primary submission via **OpenZeppelin Relayer Channels** (`{ func, auth }`), with idempotent failover to TRAMA's pool-isolated **`FeeBumpTransaction`** channels upon `HTTP 429` or `FEE_LIMIT_EXCEEDED`.
  - Strict XDR firewall allowlists only official TW V2, Factory, `USDC SAC`, and verified Smart Account contracts, blocking `sorobanCredentialsSourceAccount`.
  - **`Pool A / B / C` Budget Isolation & Bounded 3-Level Fee Tolerance (`BUG-FO-002`):** Separates onboarding (`Pool A`), routine ops (`Pool B`), and a protected exit/dispute settlement vault (**`Pool C` — *Never-Strand-Funded-Escrow***), calibrated to Protocol 30 (`CAP-0062`) ledger rent floors.
- **Universal `G...` ↔ `C...` Interoperability Matrix:**

| Client Account | Provider Account | Execution Route | Verified Status |
| :--- | :--- | :--- | :---: |
| **Passkey Smart Account (`C...`)** | **Passkey Smart Account (`C...`)** | Official TW Factory V2 + Direct Soroban RPC + Relayer (`0 XLM`) | **Verified on Testnet** |
| **Classic Wallet (`G...`)** | **Passkey Smart Account (`C...`)** | Hybrid Direct Soroban RPC + Sponsored `C...` steps | **Verified on Testnet** |
| **Passkey Smart Account (`C...`)** | **Classic Wallet (`G...`)** | Hybrid Direct Soroban RPC + Sponsored `C...` steps | **Verified on Testnet** |
| **Classic Wallet (`G...`)** | **Classic Wallet (`G...`)** | `@trustless-work/escrow-js` REST V2 / Direct RPC | **Verified on Testnet** |

*(Full operation-by-operation matrix in [`docs/architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md`](./docs/architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md)).*

---

## 7. Verifiable Zero-PII Evidences & Digital Settlement Certificates

- **Zero-PII On-Chain Policy:** Personal names, IDs, emails, photos, PDFs, private gallery URLs, and dispute narratives never touch Soroban.
- **Encrypted Check-In (`PIN / QR`) & Compact `SHA-256` Seals (`s256:<base64url>`):** 6-digit organizer PINs are encrypted at rest with `AES-256-GCM` and revealed only after cryptographic wallet/Passkey challenge proof (`SEC-01`). Deliverables anchor compact 48-byte salted `SHA-256` commitments on-chain.
- **Printable (`PDF`) & Downloadable (`JSON`) Digital Fulfillment & Settlement Certificate:** Available for partial payouts, 100% completed agreements, and arbitrated resolutions (`resolve_dispute`). Exports a zero-PII verifiable record containing `engagementId`, `s256:...` commitments, stroop-exact net provider payouts and client refunds, `SHA-256` certificate integrity digest, and direct clickable links to **Stellar Expert** and **Trustless Work Viewer**.

---

## 8. Internationalization (`ES/EN`), Reflector (`SEP-40`) & Koywe (`RampPort`)

- **Complete `ES / EN` Localization:** Automatic browser locale detection with independent persistent language and currency selectors.
- **8 Live Reference Currencies via Reflector (`SEP-40`):** Queries live on-chain FX quotes from **Reflector** (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`) for **`CLP`, `USD`, `EUR`, `ARS`, `BRL`, `MXN`, `COP`, `PEN`**—displayed strictly as read-only informational references without altering fixed `USDC` escrow amounts.
- **Koywe Crypto API (`RampPort` Status):** `KoyweRampAdapter` is implemented behind `RampPort` for LatAm corridors (`CLP, ARS, BRL, MXN, COP, PEN ↔ USDC Stellar`). Executable fiat order creation remains honestly disabled pending partner Sandbox credentials and `C-address` deposit memo bridge reconciliation.

---

## 9. Economic Sustainability (Measured Testnet vs. Modeled Mainnet)

Full XDR `TransactionMeta` forensic audit and projections live in [`docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md`](./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md) and [`docs/evidence/OLA-25-ECONOMICS-BENCHMARK.md`](./docs/evidence/OLA-25-ECONOMICS-BENCHMARK.md):

| Metric (2-Milestone Photographer Agreement) | **Measured Stellar Testnet** *(Effective Net `feeCharged` Post-Refund)* | **Modeled Stellar Mainnet** *(Analytical Estimate, `0` Mainnet TXs)* |
| :--- | ---: | ---: |
| **Recurring `C↔C` Passkey Cycle (5 txs, `0` new deploys)** | **`0.1381 XLM`** (elevated Testnet write-rent regime) | **`~0.0135 XLM`** (`~\$0.0041 USD` @ `\$0.30/XLM`, `R=1` floor) |
| **New-User `C↔C` Passkey Cycle (7 txs, +2 Lazy Deploys)** | **`0.1884 XLM`** (post-Wave-2.5 `-42%` optimization) | **`~0.0186 XLM`** (`~\$0.0056 USD` @ `\$0.30/XLM`, `R=1` floor) |
| **3-Role Guided Demo w/ 50/50 Arbitration (`CDKE2TPW...`, 7 txs)** | **`0.0618 XLM`** (`617,637 stroops` total across 7 ledgers) | **`~0.0150 XLM`** (`~\$0.0045 USD` @ `\$0.30/XLM`) |
| **1,000 Monthly Agreements Network Budget** | *Testnet funded via Friendbot* | **`~18.5 XLM/mo`** (`~\$5.56 USD` floor) · **`~729 XLM/mo`** (`~\$219 USD` conservative stress) |
| **Escrow Settlement Deduction (`2.50 USDC` example)** | `0.0075 USDC` (`0.3%` TW) · `0.00 USDC` (`0%` TRAMA) → **`2.4925 USDC` net** | `0.3%` TW protocol fee; TRAMA commercial fee is a future hypothesis |

---

## 10. Verification Taxonomy & Honest Limitations

To ensure rigorous transparency for evaluators, TRAMA strictly separates **four verification categories** (never conflating virtual or AI-assisted tests with independent human or physical hardware tests):

1. **Automated Suites & Programmatic Virtual P-256 Authenticator On-Chain E2E (`VERIFIED — DISTINCT FROM PHYSICAL HARDWARE`):** `22` Vitest suites (`95/95` deterministic offline-safe tests in `v0.3.6`; `21` suites / `90` tests in `v0.3.5-full-orbit`), zero TypeScript errors, a successful production build and zero Git hygiene findings, alongside live Stellar Testnet scripts validating `C↔C`, `C↔G`, `G↔C`, and `G↔G` agreements, external `C...` Passkey dispute arbiters (`CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D` & `CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE`), **client leftover `0.50 USDC` & provider payout `0.25 USDC` gasless withdrawals + pre-signature preflight rejections + 1-prompt empty-storage second-device reconnection** ([`docs/evidence/v036-auth-ux-testnet-withdrawals-and-reconnect.json`](./docs/evidence/v036-auth-ux-testnet-withdrawals-and-reconnect.json), contract `CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH`), Safe Lazy Deploy, backup Passkeys, on-chain revocation, `Pool A/B/C` guards, and `0%` fee stroop reconciliation ([`docs/evidence/ola4a-zero-fee-reconciliation.json`](./docs/evidence/ola4a-zero-fee-reconciliation.json) and `CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG`). *Programmatic WebAuthn assertions are never reported as physical OS/hardware biometric checks.*
2. **AI-Agent-Assisted Public Browser Walkthroughs (`VERIFIED ON LIVE DEPLOYMENT`):** Full browser execution on `https://trama-full-orbit.vercel.app/` operated by an AI browser agent—including the Dec 28, 2026 `2.50 USDC` Event Photography walkthrough with PIN check-in, 1-sig payout, `SHA-256` delivery, Milestone 2 dispute, **3rd-role Arbitrator 50/50 split**, `0.00 USDC` final escrow balance, and `7` confirmed Testnet receipts (`CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE`).
3. **Human Developer Validation & Product Observations (`VERIFIED INTERNALLY; EXTERNAL VALIDATION PENDING`):**
   - *Baseline `v0.2.0-testnet` signal (Danilo, Stellar ecosystem contributor):* Understood TRAMA's value proposition immediately on the landing page, but could not complete the photographer flow when mandatory Web3 wallet setup was required—motivating the Wave 2–3 User-First Passkey & Guided Demo redesign.
   - *Internal developer browser validation (`Ola 4B`):* Surfaced and verified fixes for `BUG-FO-001` (3rd-role Arbitrator in Guided Demo) and `BUG-FO-002` (Protocol 30 Testnet dynamic rent-floor tolerance).
   - *Developer-run physical desktop/mobile Testnet walkthrough (28-Dec-2026):* the [English demo video](https://youtu.be/NnNQRZPsFJM) records the provider-originated photography agreement, Passkey access, client acceptance and funding, check-in, two milestone payouts and settlement certificate. This is an internal developer demonstration, not an external usability study.
   - *Developer manual regression (29-Dec-2026):* existing-Passkey reconnection and previously blocked 1 USDC agreement funding succeeded after BUG-FO-005; the agreement was fully settled. Subsequent BUG-FO-006 corrected obsolete invitation and extension actions.
   - *Developer manual public `v0.3.6` validation & `0.25 USDC` Testnet transfer (31-Dec-2026):* manual developer testing on the public `v0.3.6` deployment completed, including a confirmed gasless `0.2500000 USDC` `USDC_SAC.transfer` on Stellar Testnet from Smart Account `CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ` ([Horizon TX `2c031240...`](https://horizon-testnet.stellar.org/transactions/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e), Ledger `#6545525`, [`docs/evidence/v036-developer-manual-transfer-2026-12-31.json`](./docs/evidence/v036-developer-manual-transfer-2026-12-31.json)). Specific hardware authenticator mechanisms, per-action prompt counts, and independent external user tests are not claimed where not separately documented.
   - *External independent non-Web3 human usability sessions (`Recorrido B` / Danilo re-test):* **Pending.**
4. **Physical Device Coverage (`PARTIALLY VERIFIED`):** the developer walkthrough and manual regression establish actual desktop/mobile use, but do not establish every independent Windows Hello, Touch ID, Android fingerprint, iOS Face ID, backup and recovery scenario. The complete `F1–F6` matrix remains pending where not individually documented. See [`docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md`](./docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md).

**Additional Protocol & Environment Disclosures:**
- **Stellar Testnet Only:** `assertTestnetOnlyEnvironment()` blocks Mainnet passphrases; all `USDC` balances are Testnet tokens with zero real monetary value.
- **Trustless Work Multi-Release V2 Beta Status:** Trustless Work V2 is currently an **official Beta deployed on Stellar Testnet** (while Trustless Work V1 is the active Mainnet release).
- **Non-Custodial Arbitration Governance:** Post-funding refunds require `dispute_milestone` + `resolve_dispute` signed by the contract's designated `dispute_resolver`. In the Guided Demo, switching to the `Arbitrator` role is strictly an isolated sandbox evaluation feature; commercial production governance options are detailed in [`docs/ROADMAP.md`](./docs/ROADMAP.md).
- **Sponsored Egress Vouchers on Historical Pre-`v0.3.6` Agreements:** Client leftover `USDC` withdrawal vouchers (`2` vouchers, capped at `6`) are granted idempotently upon `fund_escrow` confirmation in `v0.3.6+` (as well as on `dispute_resolve` / `withdraw_remaining_funds`) without retroactive SQL migrations; accounts that funded an agreement prior to `v0.3.6` without dispute receive client vouchers upon funding any new agreement.

---

## 11. 3-Minute Evaluation Guide & Verifiable Testnet Artifacts

Follow **[`docs/EVALUATION-GUIDE-3-MIN.md`](./docs/EVALUATION-GUIDE-3-MIN.md)** to test TRAMA in 3 minutes on https://trama-full-orbit.vercel.app/:

| Verified Full Orbit Testnet Artifact (`v0.3.0`–`v0.3.6`) | Verification Type | Official TW V2 / SAC Contract | External Explorers |
| :--- | :--- | :--- | :--- |
| **Developer Manual `0.25 USDC` Sponsored Smart Account Transfer (`v0.3.6`, `0.0013079 XLM` sponsored fee)** | Developer Manual Validation (`31 Dec 2026`, Public Deployment) | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (`USDC_SAC` from `CA7BUH2I...U7E3TQ`) | [Horizon TX (`2c031240...`)](https://horizon-testnet.stellar.org/transactions/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e) · [Stellar Expert](https://stellar.expert/explorer/testnet/tx/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e) |
| **Public Production `v0.3.6` 3-Role Guided Demo + 50/50 Arbitrator Split (`0%` TRAMA Fee, `2.50 USDC` → `0.00 USDC`, 7 TXs)** | AI-Agent Public Smoke Testnet E2E (`30 Dec 2026`) | `CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2) · [Resolve TX (`858cfd2e...`)](https://stellar.expert/explorer/testnet/tx/858cfd2e4e3d814a46cc8a570d1a1643c82bf7b83e6e9e5e2a0a80872b45073a) |
| **Client Leftover (`0.50 USDC`) & Provider (`0.25 USDC`) Gasless Withdrawals + Empty-Storage Reconnect (`v0.3.6`)** | Programmatic Virtual P-256 Live Testnet E2E (`30 Dec 2026`) | `CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH) · [Client Withdraw TX (`6ddc56fd...`)](https://stellar.expert/explorer/testnet/tx/6ddc56fd2aea84670569ced0cd1c7a4c9818f27ea4132bc33b050cd95e26f7b2) · [Provider Withdraw TX (`b1b28d7d...`)](https://stellar.expert/explorer/testnet/tx/b1b28d7da0b2441c6db7fe7027b752a5fe5d9ef596432570ef530310e03f5693) |
| **Manual Desktop (Windows) & Android Passkey Walkthrough (`1.00 USDC` → `0.9970 USDC` net, 7 TXs)** | Developer Physical Devices (`28–29 Dec 2026`, Video Demo) | `CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF) |
| **External `C...` Passkey Arbitrator + Lazy Deploy 50/50 Resolution (`1.00 USDC` → `0.00 USDC`, `D4`)** | Live Soroban Testnet Proof (`29–30 Dec 2026`) | `CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D` & `CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE` | [TW Viewer (`CAAV2ODC...`)](https://viewer.trustlesswork.com/testnet/v2/CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D) · [TW Viewer (`CBB3QH27...`)](https://viewer.trustlesswork.com/testnet/v2/CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE) · [Resolve TX](https://stellar.expert/explorer/testnet/tx/797018b2d30e2e950672e57b55b484bc44e87f702472dc2a4edfe9cdeeae5fe8) |
| **3-Role Browser Guided Demo + 50/50 Arbitrator Split (`0%` TRAMA Fee, `2.50 USDC` → `0.00 USDC`, 7 TXs)** | AI-Agent Browser Testnet E2E (`28 & 30 Dec 2026`) | `CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE` & `CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG` | [TW Viewer (`CDKE2TPW...`)](https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE) · [TW Viewer (`CD6VV4SH...`)](https://viewer.trustlesswork.com/testnet/v2/CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG) · [Funding TX](https://stellar.expert/explorer/testnet/tx/74450915ce865723f6492e4dc4010e51eddc7adf376cd88e7e15d0fe2a671427) · [Resolve TX](https://stellar.expert/explorer/testnet/tx/3c33682baf39cd6b0f0a3908d9299aff31c91c089c957cad5e6eb664c8128074) |
| **Passkey-to-Passkey Photographer (`C↔C`, `0%` TRAMA Fee → `0.997 USDC` Net)** | Virtual P-256 Automated Testnet E2E | `CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) |
| **Passkey-to-Passkey Photographer (`C↔C`, `0 XLM` User Balance)** | Virtual P-256 Automated Testnet E2E | `CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) |
| **Software Development (3 Milestones + Bilateral Deadline Extension)** | Automated Testnet E2E | `CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM) |
| **Technical Services (3 Milestones + Official Dispute & Arbiter Refund)** | Automated Testnet E2E | `CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM) |

*(Historical Stellar Chile `v0.2.0-testnet` agreements are preserved unaltered and explicitly labeled in [`docs/evidence/README.md`](./docs/evidence/README.md)).*

---

## 12. Local Installation (Clean Clone) & Quality Suite

### Prerequisites
- **Node.js 22.12+** & **pnpm 10+**
- **PostgreSQL 16+** (via `docker compose up -d` on port `5434`, or an isolated Neon Testnet database)

### Clean-Clone Quick Start
```bash
git clone https://github.com/viniciorm/trama-full-orbit.git
cd trama-full-orbit

# 1. Copy environment template (never commit .env)
cp .env.example .env
# Optional for live Testnet writes: populate server-only variables in .env:
#   TRUSTLESS_WORK_API_KEY, TRAMA_TESTNET_ADMIN_SECRET, TRAMA_TESTNET_RESOLVER_SECRET,
#   OZ_RELAYER_API_KEY, TRAMA_PIN_ENCRYPTION_SECRET (>= 32 random chars)
# (Read-only showcase agreements and full unit/integration tests work out of the box!)

# 2. Install dependencies, start isolated local PostgreSQL (port 5434) & push schema
pnpm install
docker compose up -d
pnpm db:push
pnpm db:seed-showcase

# 3. Start development server on http://localhost:3000
pnpm dev
```

### Automated Quality & Security Gates
```bash
node scripts/audit-git-hygiene.mjs   # Full Git history & working-tree zero-secret audit
pnpm typecheck                       # Strict TypeScript check (tsc --noEmit)
pnpm test                            # v0.3.6: 22 suites · 95/95 tests (v0.3.5 preserved: 21 suites · 90 tests)
pnpm build                           # Production Next.js 15 build
```

---

## Release Status & Next Steps

[Release v0.3.6-full-orbit](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.6-full-orbit) is the official competitive release on `main` (with [v0.3.5-full-orbit](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.5-full-orbit) and [v0.3.4-full-orbit](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.4-full-orbit) preserved intact as instant rollback releases; full history in [`CHANGELOG.md`](./CHANGELOG.md)). It combines progressive-disclosure **Simple / Audit (`?view=advanced`)** modes, WCAG 2.1 AA accessibility hardening, external `C...` Passkey dispute arbiters, streamlined 1-step `0 USDC` evidence anchors (`-33%` measured Guided Demo modals), mandatory pre-sign summaries and sponsorship preflights for gasless client & provider `USDC` transfers, fee-regime clarity (`0%` Full Orbit vs. preserved historical baseline), and the human-first editorial landing while preserving full internal layout continuity with the companion [demo video](https://youtu.be/NnNQRZPsFJM), [3-minute evaluation guide](./docs/EVALUATION-GUIDE-3-MIN.md) and [on-chain evidence dossier](./docs/evidence/README.md).

Next roadmap stages ([`docs/ROADMAP.md`](./docs/ROADMAP.md), not currently active features) include evolving the Smart Account into an everyday digital account experience (renaming *Withdraw USDC* to *Send USDC*, receiving `USDC` via address + QR, reusing available balances for new agreements, and account activity history), safe signature reduction (`HttpOnly` sessions and bounded grouped/session authorizations), Koywe fiat execution once partner credentials and activation requirements are satisfied, independent external user pilots, and Mainnet readiness validation.

## Documentation Index

- **[CHANGELOG.md](./CHANGELOG.md)** — Release history (`v0.2.0-testnet` baseline through `v0.3.6-full-orbit`) & verifiable Testnet contract references.

- **[docs/EVALUATION-GUIDE-3-MIN.md](./docs/EVALUATION-GUIDE-3-MIN.md)** — 3-minute international judge walkthrough & live Testnet links.
- **[docs/evidence/README.md](./docs/evidence/README.md)** — Complete on-chain evidence dossier (clearly separating Full Orbit `v0.3.0`–`v0.3.6` delta vs. preserved Stellar Chile `v0.2.0-testnet` baseline).
- **[docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md](./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md)** — Forensic Soroban XDR fee/refund audit & Mainnet unit economics.
- **[docs/architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md](./docs/architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md)** — Official Trustless Work Multi-Release V2 `G↔C` compatibility matrix.
- **[docs/ROADMAP.md](./docs/ROADMAP.md)** — Staged commercial roadmap & non-custodial arbitration governance principles.
- **[docs/OLA-4-ELIGIBILITY-AND-INFRA-RUNBOOK.md](./docs/OLA-4-ELIGIBILITY-AND-INFRA-RUNBOOK.md)** — Isolated cloud infrastructure blueprint & security hardening dossier.
- **[docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md](./docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md)** — 4-tier test taxonomy, physical Passkey checklist (`F1–F6`) & human test protocol.
- **[docs/OLA-4-DORAHACKS-AND-VIDEO-PACK.md](./docs/OLA-4-DORAHACKS-AND-VIDEO-PACK.md)** — DoraHacks submission copy & 2–3 minute English demo video script.
- **[AGENTS.md](./AGENTS.md)** — Engineering rules, security invariants, and verified Stellar Testnet constants.

---

## License

Distributed under the **MIT License** (`Copyright (c) 2026 Marcos Vinicio Reyes`). See [`LICENSE`](./LICENSE) for full terms.
