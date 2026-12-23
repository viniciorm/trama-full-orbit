<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/brand/trama-logo-primary.svg">
    <source media="(prefers-color-scheme: light)" srcset="./public/brand/trama-logo-light.svg">
    <img alt="TRAMA" src="./public/brand/trama-logo-light.svg" width="268" height="70">
  </picture>
</p>

<h3 align="center">TRAMA is a user-first, non-custodial platform for service agreements, verifiable milestones and protected payments on Stellar.</h3>
<p align="center"><strong>Built on Stellar. Designed for everyone.</strong></p>

<p align="center">
  <a href="./LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-10b981.svg"></a>
  <a href="https://stellar.expert/explorer/testnet"><img alt="Network: Stellar Testnet" src="https://img.shields.io/badge/Stellar-Testnet-0f172a.svg"></a>
  <a href="./docs/EVALUATION-GUIDE-3-MIN.md"><img alt="Release: v0.3.0-full-orbit" src="https://img.shields.io/badge/Release-v0.3.0--full--orbit-6d4aff.svg"></a>
  <a href="./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md"><img alt="Tags: Account Abstraction · Security · Infra/API · Wallet" src="https://img.shields.io/badge/Full%20Orbit-User%20First%20Passkeys%20%2B%20TW%20V2-0284c7.svg"></a>
</p>

<p align="center">
  <a href="./docs/EVALUATION-GUIDE-3-MIN.md"><strong>3-Minute Evaluator Guide</strong></a> ·
  <a href="./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md"><strong>Soroban Economic Audit</strong></a> ·
  <a href="./docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md"><strong>Trustless Work V2 Matrix</strong></a> ·
  <a href="./docs/evidence/README.md"><strong>On-Chain Evidence Dossier</strong></a>
</p>

---

## Provenance & Hackathon Baseline Disclosure (`Stellar Hacks: Full Orbit`)

> **Transparent Baseline & Evolution Declaration (English / Español)**
>
> **TRAMA Full Orbit (`v0.3.0-full-orbit`)** is an independent architectural and product evolution of our earlier open-source regional MVP **[`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar)**, whose frozen submission to *Build Your Bridge — Stellar Chile* remains **100% preserved and untouched**:
> - **Original Frozen Repository & Deployment:** [`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar) · https://trama-stellar.vercel.app/
> - **Frozen Baseline Tag:** `v0.2.0-testnet`
> - **Frozen Baseline Commit:** `2fd3b0c36858a22abc80e44d21d60acb4938aeec`
>
> **What Existed in Baseline `v0.2.0-testnet`:**
> - Classic `G...` browser wallets only (`Stellar Wallets Kit v2`), requiring extension installation and manual `XLM`.
> - Fixed 2-milestone event form in Spanish only (`CLP` reference only), client-originated only, REST-only escrow flow.
>
> **What Was Engineered Specifically During *Stellar Hacks: Full Orbit* (`v0.2.0-testnet` → `v0.3.0-full-orbit`):**
> 1. **WebAuthn Passkeys & OpenZeppelin Smart Accounts (`C...`):** `PasskeySmartAccountAdapter` (`smart-account-kit@0.11.1`, OpenZeppelin `stellar-accounts` v0.8.0 `secp256r1`), **Safe Lazy Deploy** (`0` on-chain txs at signup), Soroban RPC `getLedgerEntries` provenance & live `ContextRule` verification, multi-device recovery, backup Passkey registration, and on-chain credential revocation.
> 2. **Sponsored Gas (`0 XLM` UX) & `Pool A/B/C` Economic Protection:** Non-custodial `/api/relayer` firewall integrated with **OpenZeppelin Relayer Channels** + automatic `FeeBump` failover, dynamic fee estimation, and `Pool C` *Never-Strand-Funded-Escrow* exit-gas reservations.
> 3. **Official Trustless Work V2 1-Tx Factory & Full `G↔C` Interoperability:** Atomic 1-transaction escrow deployment via the official TW V2 Factory (`deploy_multi_release_escrow`), direct Soroban RPC `CAP-0071-02` `C-address` authorizations (`C↔C`, `C↔G`, `G↔C`, `G↔G`), 1-signature `approve_and_release_milestones`, milestone disputes (`dispute_milestone`), and non-custodial external arbiter resolution (`resolve_dispute`).
> 4. **Multi-Sector Product Engine & International UX:** Bidirectional agreement origination (provider or client), **1-Click Guided Evaluator Demo** (isolated dual-role Testnet sandbox), **6 Smart Brief Templates** on a generalized `2..5` milestone engine, full **English & Spanish (`ES/EN`)** localization, **8 live Reflector (`SEP-40`) reference currencies**, bilateral off-chain deadline extensions, `0%` TRAMA default fee reconciliation, `SEC-01..SEC-05` security closure, and decoupled **`KoyweRampAdapter` (`RampPort`)** architecture.

*(Resumen en español: TRAMA es una plataforma no custodial y User-First sobre Stellar para formalizar acuerdos de servicios, verificar cumplimiento en terreno o digital sin exponer datos personales on-chain, y liberar pagos protegidos por hitos en `USDC` firmando con la huella o Face ID del dispositivo mediante Passkeys y Smart Accounts sin exigir extensiones ni `XLM`).*

---

## Table of Contents

1. [The Problem](#1-the-problem)
2. [Value Proposition & Target Users](#2-value-proposition--target-users)
3. [Supported Use Cases & Smart Brief Templates](#3-supported-use-cases--smart-brief-templates)
4. [System Architecture](#4-system-architecture)
5. [Why Stellar & Why Trustless Work](#5-why-stellar--why-trustless-work)
6. [User-First Account Abstraction: Smart Accounts, Passkeys & Safe Lazy Deploy](#6-user-first-account-abstraction-smart-accounts-passkeys--safe-lazy-deploy)
7. [Gas Sponsorship, Official V2 Factory & Account Interoperability](#7-gas-sponsorship-official-v2-factory--account-interoperability)
8. [Verifiable Zero-PII Evidences (`PIN/QR` & Compact `SHA-256`)](#8-verifiable-zero-pii-evidences-pinqr--compact-sha-256)
9. [Internationalization (`ES/EN`), Reflector (`SEP-40`) & Koywe (`RampPort`)](#9-internationalization-esen-reflector-sep-40--koywe-rampport)
10. [Economic Sustainability (Measured Testnet vs. Modeled Mainnet)](#10-economic-sustainability-measured-testnet-vs-modeled-mainnet)
11. [Current Limitations & Honest Disclosures](#11-current-limitations--honest-disclosures)
12. [3-Minute Evaluation Guide & Verifiable Testnet Links](#12-3-minute-evaluation-guide--verifiable-testnet-links)
13. [Local Installation & Verification Suite](#13-local-installation--verification-suite)

---

## 1. The Problem

Independent service contracting—whether hiring an event photographer, a freelance software engineer, an audiovisual crew, or an on-site HVAC technician—suffers from a structural bilateral trust failure:

- **Clients** risk losing 50% upfront bank transfers agreed over informal chat threads with no enforceable delivery proof.
- **Service Providers** routinely endure 30–90 day payment delays, unilateral scope changes, or non-payment after delivering completed work.
- **Existing Web3 Escrows** fail everyday users at onboarding: asking a photographer or small business owner to install a browser extension, store a 24-word mnemonic, pass an exchange KYC just to buy `XLM` for gas, and decipher XDR payloads turns cryptographic custody into an insurmountable UX barrier.

---

## 2. Value Proposition & Target Users

**TRAMA makes Stellar invisible at the surface and verifiable at the core:**

- **Zero Web3 Friction:** Sign up and authorize milestone payments using native device biometrics (**Passkeys / WebAuthn**) with **`0 XLM`** in your wallet.
- **Bidirectional Proposals:** Either a client hiring a service or a professional pitching a quote (`/nuevo?role=provider`) can originate a shareable Smart Brief link in under 60 seconds.
- **Non-Custodial `USDC` Protection:** Funds never sit in a TRAMA bank account or custodial wallet; they lock directly inside an official **Trustless Work Multi-Release V2** smart contract on Soroban.
- **Radical Fee Transparency:** Before every signature, TRAMA displays exact gross `USDC`, the official **`0.3%` Trustless Work protocol fee**, **`0%` TRAMA platform fee**, net provider payout (`0.997 USDC` per `1.00 USDC`), and *"Network fee covered by TRAMA"*.

**Target Users:**
1. **Creative & Live Event Professionals:** Event photographers, videographers, sound/lighting engineers, producers, and cultural venues.
2. **Digital Freelancers & Agencies:** Software developers, UI/UX designers, and cross-border remote contractors.
3. **Field & Custom Fabrication Contractors:** Technical/home repair specialists, installers, carpenters, and custom workshops.
4. **Web3-Native Organizations:** DAOs, NGOs, and Stellar users operating classic `G...` wallets who want seamless `G↔C` milestone contracting with non-crypto providers.

---

## 3. Supported Use Cases & Smart Brief Templates

All vertical workflows run on **one unified, non-duplicated `2..5` milestone agreement engine** (`src/core/domain/smart-brief-templates.ts` + `AgreementService`):

| Template | Priority | Default Milestone Structure | Verification Mechanics |
| :--- | :---: | :--- | :--- |
| **Event Photography** | **P0 / P1** | M1 (`40%`): On-site arrival · M2 (`60%`): Edited high-res gallery | Encrypted 6-digit **PIN / QR check-in** + salted **`SHA-256`** delivery seal |
| **Software Development** | **P1** | M1 (`25%`): Prototype/spec · M2 (`45%`): Core build · M3 (`30%`): Handover | Salted **`SHA-256`** repo/deployment commitments across 3 releases |
| **Technical & Home Services** | **P1** | M1 (`20%`): Diagnostic visit · M2 (`50%`): Execution · M3 (`30%`): Reception | On-site **PIN / QR check-in** + **`SHA-256`** work & reception proofs |
| **Audiovisual Production** | Extended | Pre-production (`30%`) · Shoot check-in (`30%`) · Final master (`40%`) | Hybrid `SHA-256` + on-site PIN/QR + `SHA-256` |
| **Custom Manufacturing** | Extended | Design & materials (`35%`) · Assembly (`35%`) · Dispatch (`30%`) | Multi-stage `SHA-256` progress & delivery commitments |
| **Open / Custom Scope** | Extended | Configurable `2..5` milestones summing strictly to `100%` | Per-milestone selectable PIN/QR or `SHA-256` deliverable verification |

---

## 4. System Architecture

TRAMA enforces a clean **Hexagonal (Ports & Adapters)** architecture in Next.js 15 + TypeScript + Drizzle/PostgreSQL, keeping domain rules isolated from external protocols:

```mermaid
flowchart TD
  UI["Mobile-First Next.js 15 UI (ES/EN + 8 Currencies)\nGuided Demo · Smart Briefs · Pre-Sign Financial Modal"]
  Core["Core Domain & AgreementService\nState Machine · Fee Reconciliation (0.3% TW / 0% TRAMA) · Zero-PII Hashing"]

  UI --> Core
  Core --> WPort["WalletAuthPort"]
  Core --> EPort["EscrowPort"]
  Core --> FPort["FxRatePort"]
  Core --> RPort["RampPort"]

  WPort --> Passkey["PasskeySmartAccountAdapter\nsmart-account-kit v0.11.1 · OZ stellar-accounts v0.8.0 (C...)"]
  WPort --> SWK["StellarWalletsKitV2Adapter\nClassic Wallets (G...)"]
  WPort --> Sbx["TestnetSandboxWalletAdapter\nIsolated Ephemeral Guided Demo"]

  EPort --> Hybrid["HybridTrustlessWorkV2Adapter"]
  Hybrid --> TWSdk["@trustless-work/escrow-js REST V2\n(Pure G... fast-path)"]
  Hybrid --> DirectRPC["Direct Soroban RPC + Relayer Firewall\nOfficial TW Factory V2 & Multi-Release WASM"]

  DirectRPC --> Relayer["OpenZeppelin Relayer Channels\n+ Pool A/B/C Guard & FeeBump Failover"]
  FPort --> Reflector["Reflector SEP-40 Oracle\n8 Live FX Pairs on Soroban"]
  RPort --> Koywe["KoyweRampAdapter\nLatAm Fiat Rails (Decoupled)"]
```

- **PostgreSQL as Auxiliary Metadata & Permanent Receipt Ledger:** Soroban RPC retains `getTransaction` / `getEvents` for ~7 days. TRAMA persists every confirmed `tx_hash`, `ledger`, `contract_id`, signer, and `SHA-256` commitment immediately in `escrow_transactions` while verifying Smart Account ownership directly against Soroban RPC ledger entries (`getLedgerEntries`)—never trusting off-chain DB rows as financial authority.

---

## 5. Why Stellar & Why Trustless Work

- **Why Stellar & Soroban:** Native `secp256r1` (WebAuthn P-256) signature verification (`Protocol 21+`), deterministic sub-cent Mainnet execution fees, 5-second finality, first-class **`USDC` (`SAC SEP-41`)** liquidity, native `CAP-0071-02` contract-address authorization (`C...` accounts acting as first-class signers and token holders), and on-chain **`SEP-40` (Reflector)** FX feeds.
- **Why Official Trustless Work Multi-Release V2:** Instead of writing an unverified custom escrow contract in Rust, TRAMA builds on the audited ecosystem primitive (**Trustless Work Multi-Release V2**, official Testnet WASM `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`), inheriting standardized milestone custody, `0.3%` (`30 bps`) protocol fee routing (`GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF`), public auditability on **Trustless Work Escrow Viewer**, and native `approve_and_release_milestones` support.

---

## 6. User-First Account Abstraction: Smart Accounts, Passkeys & Safe Lazy Deploy

1. **Native WebAuthn (`secp256r1`) Smart Accounts (`C...`):** Powered by `smart-account-kit@0.11.1` and OpenZeppelin `stellar-accounts` v0.8.0 (`WASM c514d35e5c78223fb16c3e30210df90ac0ff22ba620ccfc99ad1ef26811d3a88`). Every financial transition requires an explicit Soroban `SorobanAuthorizationEntry` signed by the user's hardware-backed Passkey—never a mere session cookie.
2. **Safe Lazy Deploy (`autoSubmit: false`):** Registering a Passkey, exploring TRAMA, drafting proposals, and sharing invite links execute **`0` on-chain transactions**. The deterministic `C...` address is derived from the credential's cryptographic salt and public key, preventing front-running or hijacking, and is deployed automatically right before the user's first funded or on-chain action.
3. **Multi-Device Recovery, Backup Passkeys & Revocation:** Users can log in on a second device via synced Passkeys (iCloud Keychain / Google Password Manager / caBLE QR), add a backup hardware/device Passkey (`ContextRule 1+`), and revoke compromised credentials on-chain—verified directly via Soroban RPC `getLedgerEntries` without Mercury indexer single-points-of-failure.

---

## 7. Gas Sponsorship, Official V2 Factory & Account Interoperability

- **1-Transaction Official TW V2 Factory Deployment:** Escrows deploy and initialize atomically via the official Trustless Work V2 Factory (`deploy_multi_release_escrow`), eliminating orphan uninitialized contracts and saving an entire transaction round-trip.
- **1-Signature Approve & Release (`approve_and_release_milestones`):** Clients approve verified evidence and release milestone funds in a single signature (while preserving separate approve/release support when roles differ).
- **Non-Custodial Gas Sponsorship (`/api/relayer` + `Pool A/B/C`):**
  - Primary submission via **OpenZeppelin Relayer Channels** (`{ func, auth }`), with automatic idempotent failover to a dynamic **`FeeBumpTransaction`** sponsor upon `HTTP 429` or `FEE_LIMIT_EXCEEDED`.
  - Strict firewall allowlists only official TW V2, Factory, `USDC SAC`, and verified Smart Account contracts, rejecting `sorobanCredentialsSourceAccount` escalation.
  - **`Pool A / B / C` Budget Isolation:** Separates onboarding (`Pool A`), routine operations (`Pool B`), and a protected settlement/dispute reserve (**`Pool C` — *Never-Strand-Funded-Escrow***), locking exit-gas capacity before any escrow is funded.
- **Universal `G...` ↔ `C...` Interoperability Matrix (Verified on Stellar Testnet):**

| Client Account | Provider Account | Execution Route | Verified Status |
| :--- | :--- | :--- | :---: |
| **Passkey Smart Account (`C...`)** | **Passkey Smart Account (`C...`)** | Official TW Factory V2 + Direct Soroban RPC + Relayer (`0 XLM`) | **Verified on Testnet** |
| **Classic Wallet (`G...`)** | **Passkey Smart Account (`C...`)** | Hybrid Direct Soroban RPC + Sponsored `C...` steps | **Verified on Testnet** |
| **Passkey Smart Account (`C...`)** | **Classic Wallet (`G...`)** | Hybrid Direct Soroban RPC + Sponsored `C...` steps | **Verified on Testnet** |
| **Classic Wallet (`G...`)** | **Classic Wallet (`G...`)** | `@trustless-work/escrow-js` REST V2 / Direct RPC | **Verified on Testnet** |

*(Full operation-by-operation matrix in [`docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md`](./docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md)).*

---

## 8. Verifiable Zero-PII Evidences (`PIN/QR` & Compact `SHA-256`)

TRAMA enforces a strict **Zero-PII & Zero-Binary On-Chain Policy**:
- **Milestone Check-In (`PIN / QR`):** The 6-digit organizer code is stored off-chain encrypted with `AES-256-GCM` (`TRAMA_PIN_ENCRYPTION_SECRET`) and salted `SHA-256`. Revealing the PIN requires cryptographic proof of client wallet ownership (`SEC-01`: `SEP-10` for `G...` or live P-256 WebAuthn verification against on-chain `ContextRule` for `C...`).
- **Compact Deliverable Commitments (`s256:<base64url>`):** Photos, repositories, PDFs, and personal names stay off-chain. On-chain milestones store compact 48-byte salted commitments (`s256:` + 43-char `base64url` SHA-256 digest), reducing Soroban XDR ledger-write rent while remaining 100% verifiable and compatible with Trustless Work Viewer.

---

## 9. Internationalization (`ES/EN`), Reflector (`SEP-40`) & Koywe (`RampPort`)

- **Complete `ES / EN` Localization:** Automatic browser language detection with persistent user toggle across landing, templates, Passkey modals, financial summaries, Guided Demo, receipts, and recovery prompts.
- **Independent Multi-Currency Reference via Reflector (`SEP-40`):** Users choose their display currency independently of UI language. TRAMA queries live on-chain FX rates from **Reflector** (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`) for **8 verified currencies**: **`CLP`, `USD`, `EUR`, `ARS`, `BRL`, `MXN`, `COP`, `PEN`**—clearly labeled as *indicative read-only references* alongside the binding `USDC` settlement amount.
- **Koywe Crypto API (`RampPort` Status):** `KoyweRampAdapter` is implemented and decoupled behind `RampPort` for Latin American fiat corridors (`CLP, ARS, BRL, MXN, COP, PEN ↔ USDC Stellar`). Live quote/order execution remains honestly disabled pending Koywe Sandbox credentials and `C-address` deposit reconciliation validation—never simulating fake bank transfers.

---

## 10. Economic Sustainability (Measured Testnet vs. Modeled Mainnet)

During Wave 2.5, we conducted a forensic XDR `TransactionMetaV3` audit ([`docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md`](./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md)) reconciling declared maximum fees vs. post-refund net `feeCharged` stroops:

- **Why Early Pre-Refund Estimates Looked High on Testnet:** Testnet periodically operates under ~`5,000x` write-fee surge pricing (`~2.46M stroops/1KB` vs. Mainnet's `~1,000–5,000 stroops/1KB` normal regime), and pre-Wave-2.5 transactions declared conservative max buffers (`98.12 XLM` declared, of which `>99%` was refunded by Soroban).
- **Wave 2.5 Optimization Impact (`~42%` net reduction):** Combining Safe Lazy Deploy, 1-tx Official TW V2 Factory, 1-signature `approve_and_release_milestones`, compact `base64url` evidence hashes, and tight `FeeBump` inclusion bids reduced full-cycle sponsored costs dramatically:

| Metric (2-Milestone Photographer Agreement, `C↔C` Passkeys) | **Measured Stellar Testnet** *(Effective Net Post-Refund)* | **Modeled Stellar Mainnet** *(Estimated Normal Regime, Not Live Mainnet Tx)* |
| :--- | ---: | ---: |
| **Recurring Users (`0` new Smart Account deploys)** | **`0.1384 XLM`** (5 txs total) | **`~0.0468 XLM`** (`~$0.0056 USD` @ `$0.12/XLM`) |
| **2 Brand-New Users (+2 on-demand Smart Account deploys)** | **`0.3156 XLM`** (7 txs total) | **`~0.1142 XLM`** (`~$0.0137 USD` @ `$0.12/XLM`) |
| **Modeled Monthly Network Sponsorship (`1,000` agreements/mo, 40% new users)** | *Testnet free via Friendbot* | **`~75–120 XLM / month`** (`~$9–$15 USD/mo` expected; `~$48 USD/mo` adverse 3x surge) |
| **User Settlement Deduction (`100.00 USDC` agreement)** | `0.30 USDC` (`0.3%` TW) · `0.00 USDC` (`0%` TRAMA) → **`99.70 USDC` net** | Same protocol fee (`0.3%` TW); TRAMA commercial fee TBD |

> **Important Distinction:** Testnet figures above are **measured on-chain net `feeCharged` values** on Stellar Testnet. Mainnet figures are **analytical models** derived from current Mainnet network config ledger parameters and measured Soroban CPU/read/write footprints—no real-money Mainnet transactions have been executed, and third-party commercial SaaS tiers (OpenZeppelin Channels Mainnet plan, Koywe merchant fees) remain separate from pure Stellar network gas.

---

## 11. Current Limitations & Honest Disclosures

1. **Stellar Testnet Only:** `v0.3.0-full-orbit` operates exclusively on **Stellar Testnet** using test `USDC` with zero monetary value (`assertTestnetOnlyEnvironment()` blocks Mainnet passphrases).
2. **Post-Funding Refunds Require Dispute Resolution (`dispute_resolver` Dependency):** By design of the official Trustless Work Multi-Release V2 contract, `withdraw_remaining_funds` cannot unilaterally pull funds assigned to unresolved milestones. Returning locked funds to a client after funding requires `dispute_milestone` followed by `resolve_dispute` signed by the contract's designated non-custodial `dispute_resolver`. TRAMA holds **no administrative backdoor** and does not guarantee automatic fund recovery if an external arbiter becomes unavailable.
3. **Physical WebAuthn vs. Virtual Authenticator Validation:** Automated E2E suites validate real P-256 WebAuthn signatures using virtual authenticators against Soroban Testnet; physical device matrix results (Desktop/Android/iOS) and external human test observations are tracked separately in [`docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md`](./docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md).
4. **Koywe Fiat On/Off-Ramp:** Architectural adapter (`KoyweRampAdapter`) and corridor mappings are complete behind `RampPort`, awaiting Sandbox API credentials before enabling executable fiat orders.
5. **Long-Lived Soroban State TTL:** Long-duration commercial agreements (>30–90 days on Mainnet) will require automated Soroban archival/TTL extension maintenance budgeted in `Pool C`.

---

## 12. 3-Minute Evaluation Guide & Verifiable Testnet Links

Start with **[`docs/EVALUATION-GUIDE-3-MIN.md`](./docs/EVALUATION-GUIDE-3-MIN.md)** for a step-by-step walkthrough:

- **Option A — 1-Click Guided Evaluator Demo (No Wallet / No Passkey Setup):** Launch an isolated live Testnet agreement from the home page and toggle between **Client** and **Provider** in English or Spanish.
- **Option B — Real Passkey-to-Passkey Flow:** Open two browser sessions, authenticate via device Passkey (`0 XLM`), claim 1-click Testnet `USDC`, and complete a full milestone escrow.
- **Option C — Direct On-Chain Audit (Live Stellar Testnet Contracts):**
  - **Passkey-to-Passkey Photographer E2E (`C↔C`):** [`CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS`](https://viewer.trustlesswork.com/testnet/v2/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) ([Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS))
  - **3-Milestone Software Dev + Deadline Extension:** [`CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM`](https://viewer.trustlesswork.com/testnet/v2/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM)
  - **3-Milestone Technical Services + Dispute/Arbiter Refund:** [`CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM`](https://viewer.trustlesswork.com/testnet/v2/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM)
  - **Guided Evaluator Demo Escrow:** [`CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A`](https://viewer.trustlesswork.com/testnet/v2/CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A)

---

## 13. Local Installation & Verification Suite

### Prerequisites
- **Node.js 22.12+** & **pnpm 10+**
- **PostgreSQL 16+** (via `docker compose up -d` on port `5434` or a dedicated Neon Testnet database)

### Quick Setup
```bash
# 1. Copy environment template (never commit .env)
cp .env.example .env
# Populate server-only Testnet variables (DATABASE_URL, TRUSTLESS_WORK_API_KEY,
# TRAMA_GAS_SPONSOR_SECRET_KEY, OZ_RELAYER_API_KEY, TRAMA_PIN_ENCRYPTION_SECRET)

# 2. Start local PostgreSQL & push Drizzle schema
docker compose up -d
pnpm install
pnpm db:push

# 3. Start development server on http://localhost:3000
pnpm dev
```

### Automated Quality & Security Gates
```bash
node scripts/audit-git-hygiene.mjs   # Full Git history & working-tree zero-secret audit
pnpm typecheck                       # Strict TypeScript check (tsc --noEmit)
pnpm test                            # 52 unit & PostgreSQL integration tests (Vitest)
pnpm build                           # Production Next.js 15 build
```

---

## Documentation Index

- **[docs/EVALUATION-GUIDE-3-MIN.md](./docs/EVALUATION-GUIDE-3-MIN.md)** — 3-minute international judge walkthrough & live Testnet links.
- **[docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md](./docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md)** — Forensic Soroban XDR fee/refund audit & Mainnet unit economics.
- **[docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md](./docs/evidence/TW-V2-COMPATIBILITY-MATRIX.md)** — Official Trustless Work Multi-Release V2 `G↔C` compatibility matrix.
- **[docs/OLA-4-ELIGIBILITY-AND-INFRA-RUNBOOK.md](./docs/OLA-4-ELIGIBILITY-AND-INFRA-RUNBOOK.md)** — Eligibility checklist, isolated infra blueprint, `0.987` vs `0.997 USDC` reconciliation & security controls.
- **[docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md](./docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md)** — Physical Passkey test matrix & human product validation sheets.
- **[docs/OLA-4-DORAHACKS-AND-VIDEO-PACK.md](./docs/OLA-4-DORAHACKS-AND-VIDEO-PACK.md)** — Final DoraHacks submission copy & English demo video script/storyboard.
- **[AGENTS.md](./AGENTS.md)** — Engineering rules, security invariants, and verified Stellar Testnet constants.

---

## License

Distributed under the **MIT License** (`Copyright (c) 2026 Marcos Vinicio Reyes`). See [`LICENSE`](./LICENSE) for full terms.
