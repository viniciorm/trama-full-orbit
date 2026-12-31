# Changelog — TRAMA Full Orbit

All notable technical, UX, security, and verification milestones of **TRAMA Full Orbit** ([`viniciorm/trama-full-orbit`](https://github.com/viniciorm/trama-full-orbit)) are documented in this file.

> **Provenance & Preservation Notice:** The regional MVP baseline delivered to *Build Your Bridge — Stellar Chile* (**`v0.2.0-testnet`**, commit `2fd3b0c36858a22abc80e44d21d60acb4938aeec`) remains **100% frozen and untouched** in its original repository ([`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar)), deployment (`https://trama-stellar.vercel.app/`), and database.

---

## [`v0.3.6-full-orbit`](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.6-full-orbit) — 2026-12-31 *(Official Competitive Release — Authorization Friction Reduction & Gasless Transfer Hardening)*

### Highlights (`P0.2` & Scoped `P0.3` — Zero Schema Migrations, Zero Contract Changes)
- **Non-Financial Evidence Step Streamlining (`P0.2`):**
  - Removed redundant `0 USDC` Pre-Sign confirmation modals on `milestone_checkin` and `milestone_evidence` (`requiresExplicitPreSignModal`), cutting Pre-Sign modals across a full 2-milestone arbitrated Guided Demo cycle by **`-33%` (measured in live browser: `6 → 4` modals, `23 → 21` clicks)** while preserving **100% of Trustless Work V2 cryptographic signatures** (`service_provider.require_auth()`) and displaying explicit inline 1-step authorization disclosures.
  - Added the exact affected `USDC` milestone amount (+ Reflector reference currency equivalent) and escrow-freeze notice to the `milestone_dispute` Pre-Sign modal.
- **Mandatory Withdrawal Pre-Sign Financial Summary & Sponsorship Preflight (`P0.2` + `P0.3`):**
  - Added a 2-step gasless `USDC` withdrawal flow in the Account Security panel:
    1. **Advisory Pre-Signature Eligibility Check (`GET /api/relayer?action=preflight_usdc_egress`):** Verifies voucher quota, `Pool B` circuit breaker, live `OZ_SMART_ACCOUNT_WASM_V080` & non-revoked `credentialId`, `USDC` balance, and classic `G...` recipient existence + `USDC` trustline **before** prompting WebAuthn (`0` wasted biometric prompts on ineligible transfers).
    2. **Mandatory Financial Summary (`withdraw-presign-summary`):** Displays **network** (`Stellar Testnet · Test USDC`), **exact decimal amount** (+ Reflector equivalent), **full recipient address** (`G...` or `C...`), **fees** (`0%` transfer · `$0 / 0 XLM` covered by TRAMA), **`MEMO` notice** on `G...` accounts, and **irreversibility warning**, passing an immutable exact decimal string snapshot to `kit.transfer` (zero float rounding or summary-to-signature drift).
  - **Authoritative Submit Re-Validation:** `POST /api/relayer` (`sponsorAndSubmitFuncAuth` + `validateRelayerFuncAndAuthFirewall`) independently re-enforces XDR sender/recipient/amount binding (`RELAYER_SAC_AUTH_INVOCATION_MISMATCH`), `to !== from` self-transfer rejection, live `OZ_SMART_ACCOUNT_WASM_V080` provenance, classic `G...` recipient trustline readiness, in-flight payload deduplication, and atomic PostgreSQL voucher consumption (`<= 6` cap, zero overdraft under concurrency).
- **Client Leftover `USDC` Withdrawal Unblocked & Idempotent Voucher Grant (`P0.3`):**
  - Grants `2` bounded egress vouchers (`LEAST(remaining + 2, 6)`) to a non-sandbox Smart Account Client (`C...`) strictly once per newly persisted `fund_escrow` `tx_hash` after `SEC-02` verifies on-chain escrow funding, keeping unfunded faucet/Sybil accounts at `0` vouchers (`HTTP 403 USDC_EGRESS_VOUCHER_REQUIRED`).
  - *Historical Scope Note (Zero Retroactive SQL Migration):* Agreements funded prior to `v0.3.6` that concluded without dispute/cancellation receive client vouchers upon funding any new agreement in `v0.3.6+`.
- **Accessible 1-Click Copy Account Address & Safe Single-Prompt Passkey Reconnection (`P0.3`):**
  - Added 1-click Copy Address buttons in both `TramaHeader` and the Account Security modal (`Simple` & `Audit · Web3` modes, `ES`/`EN`, Desktop & Mobile).
  - Eliminated double WebAuthn prompts on deployed/empty-storage browsers (`kit.connectWallet({ fresh: true })` requiring strictly `1` fresh WebAuthn assertion and `0` post-JIT hydration prompts) while preserving **100%** of `SmartAccountKit`'s `assertAcceptedCode`, `verifyWalletBirth`, `signerMatchesCredential`, live `readContextRule` revocation, and `verifyFreshAssertion` checks.
- **Quality & Verifiable Stellar Testnet Artifacts (`v0.3.6`):**
  - **`22/22` Vitest suites passed (`95/95` deterministic offline-safe tests)** · `0` TypeScript errors · `0` Git hygiene findings.
  - **Programmatic Virtual WebAuthn Live Stellar Testnet E2E** *(explicitly distinguished from physical hardware authenticator tests)*: [`CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH`](https://viewer.trustlesswork.com/testnet/v2/CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH) — Client leftover `0.50 USDC` gasless withdrawal ([TX `6ddc56fd...`](https://stellar.expert/explorer/testnet/tx/6ddc56fd2aea84670569ced0cd1c7a4c9818f27ea4132bc33b050cd95e26f7b2), `0.0013003 XLM` net sponsored fee), Provider payout `0.25 USDC` gasless withdrawal ([TX `b1b28d7d...`](https://stellar.expert/explorer/testnet/tx/b1b28d7da0b2441c6db7fe7027b752a5fe5d9ef596432570ef530310e03f5693)), and 1-prompt empty-storage second-device reconnection against live Soroban Testnet RPC ([`docs/evidence/v036-auth-ux-testnet-withdrawals-and-reconnect.json`](./docs/evidence/v036-auth-ux-testnet-withdrawals-and-reconnect.json)).
  - **Developer Manual Public Deployment Validation (`31 Dec 2026`):** Confirmed `0.2500000 USDC` gasless `USDC_SAC.transfer` on Stellar Testnet from Smart Account `CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ` (`sorobanCredentialsAddressV2`, `0.0013079 XLM` sponsored fee, Ledger `#6545525`) — [Horizon TX `2c031240...`](https://horizon-testnet.stellar.org/transactions/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e) · [Stellar Expert](https://stellar.expert/explorer/testnet/tx/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e) ([`docs/evidence/v036-developer-manual-transfer-2026-12-31.json`](./docs/evidence/v036-developer-manual-transfer-2026-12-31.json); recorded strictly as developer manual validation without claiming undocumented hardware specifics or external user studies).
  - **Public Production 3-Role Guided Demo Smoke Test (`0%` TRAMA Fee, `7` receipts, `0.00 USDC` final escrow balance):** [`CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2`](https://viewer.trustlesswork.com/testnet/v2/CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2) ([Resolve TX `858cfd2e...`](https://stellar.expert/explorer/testnet/tx/858cfd2e4e3d814a46cc8a570d1a1643c82bf7b83e6e9e5e2a0a80872b45073a)) alongside local measured cycle [`CBZU6ODPHUIK5KBSUJGAJ6NRECY6BPQA3KF7ZVYV6OQM3Q2D2N6KTK64`](https://viewer.trustlesswork.com/testnet/v2/CBZU6ODPHUIK5KBSUJGAJ6NRECY6BPQA3KF7ZVYV6OQM3Q2D2N6KTK64).

---

## [`v0.3.5-full-orbit`](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.5-full-orbit) — 2026-12-30 *(Preserved Rollback Release)*

### Highlights (User-First Polish, Progressive Disclosure, Accessibility & Security Hardening)
- **Progressive Disclosure (`D2`):** Added two user-selectable view modes across internal workspaces (`/nuevo`, `/acuerdos/[slug]`) and the header:
  - **Simple Mode (default):** Plain-language everyday terminology (*Protected money*, *Receipts*, *Passkey / Biometrics*) with technical contract details neatly folded.
  - **Audit · Web3 Mode (`?view=advanced`):** Full technical transparency exposing full `C...`/`G...` addresses, Soroban contract IDs, `SHA-256` commitments, ledger numbers, live Soroban RPC contract state, and explorer deep links.
- **WCAG 2.1 AA Contrast & Keyboard Accessibility (`D3`):**
  - Hardened color tokens (`#047857` primary emerald action buttons, `#3F4756`/`#475569` secondary text, `#0B1020` obsidian header) verified across **17 foreground/background token pairs (`>= 4.5:1`)** in automated unit tests.
  - Added `Skip to main content` link, cyclic focus trap + `Escape` dismissal + focus restoration across all 4 modal dialogs and the mobile header drawer (`useAccessibleModal`), `aria-current="step"` on the 5-stage lifecycle stepper, and `role="tablist"` / `role="tab"` / `role="tabpanel"` semantics.
- **Human-First Hybrid Editorial Landing (`D7`) with Video Continuity:**
  - Obsidian header (`#0B1020`) with official `trama-logo-primary.svg` and simplified single-row mobile controls on `/`, warm ivory surface (`#FAF8F4`), role-differentiated primary CTAs, interactive `Client ↔ Provider` Bilateral Pact Board (explicitly labeled *Illustrative example* with full non-truncated mobile labels at `360px`–`390px`), woven dual-ribbon `Agree · Protect · Verify · Pay`, 3 original documentary photographs (`/public/landing/*.jpg`), and dark *Built on Stellar. Designed for everyone.* technical architecture section (*"Building trust between people who work together."*).
  - Preserved the light header (`bg-white/95` + `trama-logo-light.svg`) and internal layout on `/nuevo` and `/acuerdos/[slug]` for 100% visual continuity with the published `1:56` English walkthrough video (`https://youtu.be/NnNQRZPsFJM`).
- **External Passkey Smart Account (`C...`) Dispute Arbiters (`D4`):**
  - Enabled optional external `C...` (Passkey Smart Account) or `G...` addresses as `dispute_resolver` in agreement creation, enforcing strict separation from `clientAddress` and `providerAddress` and persisting cross-device Lazy-Deploy payloads so undeployed `C...` arbiters deploy just-in-time on `resolve_dispute`.
- **Relayer & WebAuthn Security Hardening:**
  - Enforced `callerContext` (`'public_http'` vs. `'internal_agreement_service'`) on `/api/relayer` so public HTTP requests strictly accept `create_smart_account` only.
  - Isolated off-chain WebAuthn/ManageData challenge domains (`deliverable-reveal`, `extension-mutation`, `cancel-unfunded`) and pinned `expectedRpId`.
  - Added post-funding Soroban RPC replica-lag retry (`getLiveEscrowContractState`) and downloadable `.txt` backup credential bundle + `MEMO` exchange warning on `C...` withdrawals.
- **Fee-Regime Clarity & Zero-Fee Dispute Summation Fix:**
  - Unified `resolveAgreementFeeRegime` and `formatFeePolicyParenthetical` across the landing, sidebar, pre-sign modal, arbitrator live preview, and PDF/JSON settlement certificates to distinguish **`0%` TRAMA fee** on new Full Orbit operations (`0.3%` official Trustless Work protocol fee only) from preserved read-only historical Stellar Chile (`v0.2.0-testnet`) records (`1%` historical test parameter kept unaltered on-chain).
  - Fixed zero-amount stroop summation (`sumNonNegativeUsdcAmounts`) when opening the `resolve_dispute` pre-sign summary under `0%` TRAMA fee.
- **Quality & Verifiable Stellar Testnet Artifacts (`v0.3.5`):**
  - **`21/21` Vitest suites passed (`90/90` tests)** · `0` TypeScript errors · `0` Git hygiene findings.
  - External Passkey `C...` Lazy-Deploy Arbitrator 50/50 settlements on Stellar Testnet:
    - [`CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D`](https://viewer.trustlesswork.com/testnet/v2/CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D) ([Resolve TX `ce555ca2...`](https://stellar.expert/explorer/testnet/tx/ce555ca2da6496513b429176434fbabf5d1e6459cb3a289de59aee8fca7c2aee))
    - [`CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE`](https://viewer.trustlesswork.com/testnet/v2/CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE) ([Resolve TX `797018b2...`](https://stellar.expert/explorer/testnet/tx/797018b2d30e2e950672e57b55b484bc44e87f702472dc2a4edfe9cdeeae5fe8))
  - Full 3-role browser Guided Demo + 50/50 Arbitrator settlement with `0%` TRAMA fee (`2.50 USDC` → `1.74475 USDC` net provider + `0.74775 USDC` net client + `0.0075 USDC` TW `0.3%` → `0.00 USDC` left, 7 receipts):
    - [`CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG`](https://viewer.trustlesswork.com/testnet/v2/CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG) ([Resolve TX `3c33682b...`](https://stellar.expert/explorer/testnet/tx/3c33682baf39cd6b0f0a3908d9299aff31c91c089c957cad5e6eb664c8128074))

---

## [`v0.3.4-full-orbit`](https://github.com/viniciorm/trama-full-orbit/releases/tag/v0.3.4-full-orbit) — 2026-12-29 *(Preserved Rollback Point)*

- **`BUG-FO-006` Lifecycle Action Matrix:** Enforced role- and state-aware action visibility and server-side guards across all agreement and milestone states (hiding obsolete invitation copying on funded/settled agreements and hiding deadline extension requests once milestone evidence is submitted, while keeping audit links and PDF/JSON certificates permanently accessible). Verified on contract [`CCJM2IZT2GR4LPDAGLO4G7DJKU5FQVQTWKLT6XVDUKPAADISOSJ7XRQL`](https://viewer.trustlesswork.com/testnet/v2/CCJM2IZT2GR4LPDAGLO4G7DJKU5FQVQTWKLT6XVDUKPAADISOSJ7XRQL).

---

## `v0.3.1-full-orbit` – `v0.3.3-full-orbit` — 2026-12-28 to 2026-12-29

- **`v0.3.3-full-orbit` (`BUG-FO-005`):** Auto-renewal of expired Lazy-Deploy `CreateContractV2` authorizations (`Error(Auth, InvalidInput)`) and seamless 1-touch reconnection for existing Passkeys; verified manually across Windows PC + Android device on [`CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF`](https://viewer.trustlesswork.com/testnet/v2/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF).
- **`v0.3.2-full-orbit` (`BUG-FO-004`):** Fixed RFC 4648 Base64URL normalization (`_` → `/`, `-` → `+`) across WebAuthn Passkey challenges, recovery bundles, and deliverable access proofs.
- **`v0.3.1-full-orbit` (`BUG-FO-003`):** Replaced unreachable sample URLs in Guided Demo with genuine domain-hosted sample preview routes (`/acuerdos/[slug]/demo-entregable/[milestoneNumber]`) and authenticated private HTTPS deliverable reveal for real agreements.

---

## `v0.3.0-full-orbit` — 2026-12-28

- **User-First Architecture:** WebAuthn Passkeys (`secp256r1` `CAP-0051`) + OpenZeppelin Smart Accounts (`C...`, `smart-account-kit@0.11.1`), Safe Lazy Deploy (`0` signup txs), OpenZeppelin Relayer Channels + deterministic `FeeBump` failover, `Pool A/B/C` economic guards, and Protocol 30 dynamic fee tolerance (`BUG-FO-002`).
- **Official Trustless Work V2 1-Tx Factory & 3-Role Guided Demo (`BUG-FO-001`):** Atomic `tw_new_multi_release_escrow` deployment, full `G↔C` interoperability, 1-signature `approve_and_release_milestones`, 3-role isolated Guided Demo (`Client`, `Provider`, `Arbitrator` on [`CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE`](https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE)), 6 Smart Brief templates, `ES/EN` i18n, 8 live Reflector (`SEP-40`) reference currencies, printable PDF & verifiable JSON Zero-PII settlement certificates, and decoupled `KoyweRampAdapter` (`RampPort`).

---

## `v0.2.0-testnet` — 2026-12-20 *(Frozen Stellar Chile Baseline)*

- Frozen regional MVP delivered to *Build Your Bridge — Stellar Chile* ([`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar), commit `2fd3b0c36858a22abc80e44d21d60acb4938aeec`, `https://trama-stellar.vercel.app/`), preserved completely untouched.
