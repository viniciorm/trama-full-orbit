# TRAMA Full Orbit — DoraHacks Submission Pack & English Video Scripts (`v0.3.6-full-orbit`)

> **Submission Control Rule:**
> - **Do NOT auto-submit to DoraHacks.** All copy below is finalized and verified so you can review and paste it directly into your authenticated DoraHacks submission session.
> - **Published English Demo Video (`1:56`):** https://youtu.be/NnNQRZPsFJM *(recorded on real desktop Windows + Android device walkthrough, `0.40 + 0.60 USDC` Event Photography Passkey lifecycle, settlement certificate, and Trustless Work Viewer)*.
> - Every claim below corresponds strictly to verifiable artifacts on **`https://trama-full-orbit.vercel.app/`**, **[`viniciorm/trama-full-orbit`](https://github.com/viniciorm/trama-full-orbit)**, and **Stellar Testnet**.

---

## Part 1 — Final DoraHacks Submission Fields (English)

### 1. Project Name
`TRAMA`

### 2. Tagline
`Built on Stellar. Designed for everyone.`

### 3. One-Line Positioning Statement
`TRAMA is a user-first, non-custodial platform for service agreements, verifiable milestones and protected payments on Stellar.`

### 4. Selected Tracks / Tags
- `Account Abstraction`
- `Security`
- `Infra / API`
- `Wallet`

### 5. Public Links
- **Live Public Application:** `https://trama-full-orbit.vercel.app/`
- **English Demo Video (`1:56`):** `https://youtu.be/NnNQRZPsFJM`
- **GitHub Repository:** `https://github.com/viniciorm/trama-full-orbit` (`v0.3.6-full-orbit`, MIT License; `v0.3.5-full-orbit` preserved rollback)
- **3-Minute Evaluator Guide:** `https://github.com/viniciorm/trama-full-orbit/blob/main/docs/EVALUATION-GUIDE-3-MIN.md`
- **Forensic Soroban Cost Audit:** `https://github.com/viniciorm/trama-full-orbit/blob/main/docs/evidence/TRAMA-SOROBAN-COST-AUDIT.md`

### 6. Elevator Pitch (Short Description — <= 280 chars)
`User-first service agreements, PIN/QR + SHA-256 verification, and non-custodial milestone escrows on Stellar. Sign with Passkeys (OpenZeppelin Smart Accounts), operate with 0 XLM via sponsored gas, settle in USDC on official Trustless Work V2, and export verifiable certificates.`

### 7. Full BUIDL Description (Ready to Paste on DoraHacks)

#### The Problem
Independent photographers, audiovisual crews, cultural service providers, and freelance professionals across Latin America and global markets lose deals and income every day to a bilateral trust gap: clients hesitate to wire 50% upfront over chat without proof of attendance, while creators routinely face 30–90 day payment delays, informal scope disputes, or non-payment after delivering their work. Closed marketplaces charge `10%–20%` fees even when the professional brings their own client, and traditional Web3 escrow tools block everyday users at step one by demanding browser wallet extensions, seed phrases, and manual `XLM` gas purchases.

#### Our Solution: TRAMA (`v0.3.6-full-orbit`)
**TRAMA is a user-first, non-custodial platform for service agreements, verifiable milestones and protected payments on Stellar.**  
*TRAMA — Trust in Every Milestone. · Built on Stellar. Designed for everyone.*

With TRAMA, an event photographer or creative contractor can send a structured proposal in 60 seconds, sign in with their device's fingerprint or Face ID (**WebAuthn Passkeys + OpenZeppelin Smart Accounts `C...`**), share a direct link, verify on-site arrival and digital delivery without exposing personal data on-chain, get paid milestone-by-milestone in **`USDC` (`SAC SEP-41`)** with **`0 XLM` required**, transfer settled or leftover `USDC` gaslessly with pre-sign safety checks, and export a **Zero-PII Digital Fulfillment & Settlement Certificate (`PDF / JSON`)**.

#### How It Works (End-to-End User-First Flow)
1. **Bidirectional Smart Brief Templates:** Either the service provider (`/nuevo?role=provider`) or the client configures a milestone agreement on a single reusable `2..5` milestone engine—led by **Event Photography**, **Audiovisual Production**, **Software Development**, and **Technical & Home Services**.
2. **Passkey Onboarding with Safe Lazy Deploy:** Users authenticate via native `secp256r1` WebAuthn (`CAP-0051`). TRAMA derives their deterministic OpenZeppelin Smart Account (`C...`, `smart-account-kit@0.11.1`, OZ `stellar-accounts` v0.8.0) with **`0` on-chain transactions at signup**, deploying Just-In-Time only when real `USDC` funding and exit reserves are confirmed. Classic Stellar wallets (`G...` via **Stellar Wallets Kit v2**) interoperate seamlessly across all 4 combinations (`C↔C`, `C↔G`, `G↔C`, `G↔G`).
3. **1-Tx Non-Custodial Escrow via Official Trustless Work V2:** Funds lock directly inside an official **Trustless Work Multi-Release V2** contract deployed atomically via the official TW V2 Factory (`tw_new_multi_release_escrow`), settled in **`USDC` (`SAC SEP-41`)** alongside live read-only references across **8 currencies (`CLP, USD, EUR, ARS, BRL, MXN, COP, PEN`)** powered by **Reflector (`SEP-40`)**.
4. **Zero-PII Verification (`-33%` Less Modal Friction), 1-Signature Payouts, Gasless `USDC` Transfers & Non-Custodial Arbitration:** On-site arrival is verified via `AES-256-GCM` protected **PIN / QR check-in**, while deliverables anchor compact **`SHA-256` commitments (`s256:<base64url>`)** on Soroban—streamlined in `v0.3.6` to **1 direct cryptographic step (`0` redundant modals on `0 USDC` evidence anchors)** while preserving `100%` of Trustless Work V2 `require_auth()` signatures. For every fund-moving or dispute action, users review an explicit Pre-Sign Financial Summary (`0.3%` official Trustless Work fee, `0%` TRAMA fee, *"Network fee covered by TRAMA"*, exact disputed `USDC` balance, or mandatory transfer summary with pre-signature sponsorship preflight) and execute `approve_and_release_milestones`, gasless `USDC_SAC.transfer`, or non-custodial `resolve_dispute` backed by TRAMA's **`Pool A/B/C` Never-Strand-Funded-Escrow** engine and **OpenZeppelin Relayer Channels**.
5. **Verifiable Digital Settlement Certificate (`PDF / JSON`):** For partial payouts, full completions, or arbitrated splits, either party can print/save a clean **PDF certificate** or download a **cryptographically digested JSON certificate** containing zero PII and direct links to **Stellar Expert** and **Trustless Work Viewer**.

#### Market Fit, Pilot Strategy & Economic Model *(Explicit Hypotheses)*
- **Initial Beachhead:** Event photography, audiovisual production, cultural services, and independent professionals contracting direct engagements (`\$100–\$2,500 USD`), plus potential future headless API integration into cultural/event ecosystems such as **CulturaGO** *(potential future integration use case, not currently active)*.
- **90-Day Pilot & Commercial Hypothesis:** In `v0.3.6-full-orbit`, TRAMA charges **`0%` platform fee** on Stellar Testnet. As a commercial hypothesis pending field and legal validation, a future **`0.75%–1.50%`** transactional fee (particularly compelling on cross-border LatAm creative/software engagements where providers hold `USDC` at `~1.05%–1.80%` all-in vs. `5%–12%` traditional rails, high-stakes live-event engagements `> \$100–\$150 USD`, or B2B multi-crew SaaS tiers) covers modeled Mainnet Soroban gas (`~\$0.0041–\$0.0056 USD` per 2-milestone Passkey agreement at `\$0.30/XLM`, `< 1.5%` of gross fee revenue), keeping Koywe fiat conversion spreads and Mainnet relayer plans explicitly separate.
- **Authentic Feedback Signal:** An informal exploration of our earlier `v0.2.0-testnet` prototype by Danilo (a Stellar ecosystem contributor) confirmed that the value proposition was immediately clear on arrival, while mandatory Web3 wallet setup blocked completing the photographer flow—directly driving Full Orbit's Passkey + 3-Role Guided Demo architecture.

#### Provenance, Baseline & Full Orbit Delta
**TRAMA Full Orbit (`v0.3.6-full-orbit`)** is an independent evolution of our own regional prototype [`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar) (preserved untouched at tag `v0.2.0-testnet`, commit `2fd3b0c36858a22abc80e44d21d60acb4938aeec`, which supported only `G...` browser wallets, a fixed 2-milestone Spanish/CLP form, and REST-only escrow calls). All Passkey/Smart Account (`C...`) flows, Safe Lazy Deploy, 1-prompt empty-storage reconnection, OpenZeppelin Relayer + `Pool A/B/C` economic guards, idempotent gasless client/provider `USDC` transfers with preflight & mandatory summaries, 1-tx Official TW V2 Factory & `G↔C` direct RPC interoperability, external `C...` Passkey arbiters, 3-Role Guided Demo (`Client / Provider / Arbitrator`), Simple/Advanced progressive disclosure (`?view=advanced`), WCAG 2.1 AA hardening, 6 Smart Brief templates, `ES/EN` + 8 Reflector currencies, Digital Settlement Certificates (`PDF/JSON`), and `KoyweRampAdapter` were built during **Stellar Hacks: Full Orbit**.

#### Verification Status & Honest Boundaries (4-Category Separation)
- **Automated Suites & Programmatic Virtual P-256 On-Chain E2E (Distinct from Physical Hardware):** **`22` Vitest suites (`95/95` offline-safe deterministic tests)**, `0` TypeScript errors, clean production Next.js 15 build, and `0` Git hygiene findings, plus live Stellar Testnet contracts across `C↔C / C↔G / G↔C / G↔G` (`CD2GK44V...`), external `C...` Passkey arbiters (`CAAV2ODC...`, `CBB3QH27...`), and automated client (`0.50 USDC`) & provider (`0.25 USDC`) gasless withdrawals + 1-prompt empty-storage reconnect (`CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH`).
- **Developer Manual Validation (`28–31 Dec 2026`):** Full `1.00 USDC` (`0.40 + 0.60 USDC`) Event Photography Passkey lifecycle verified across **Windows PC and Android device** (`CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF`, `0.00 USDC` final escrow balance, `7` confirmed receipts, recorded in [https://youtu.be/NnNQRZPsFJM](https://youtu.be/NnNQRZPsFJM)), followed on **31 Dec 2026** by developer manual public `v0.3.6` validation including a confirmed gasless **`0.2500000 USDC` `USDC_SAC.transfer`** on Stellar Testnet ([Horizon TX `2c031240...`](https://horizon-testnet.stellar.org/transactions/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e), Ledger `#6545525`; undocumented hardware/prompt specifics and external user studies are not claimed).
- **AI-Agent-Assisted Public Browser Walkthroughs (`28 & 30 Dec 2026`):** Full `2.50 USDC` Event Photography cycles with PIN check-in, 1-sig payout, `SHA-256` delivery, dispute, and **50/50 Arbitrator split** verified on `https://trama-full-orbit.vercel.app/` (`CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE` and `v0.3.6` smoke contract `CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2`, `21` measured clicks, `4` Pre-Sign modals, `0.00 USDC` final escrow balance, `7` confirmed receipts).
- **Remaining Physical Matrix & External Human Usability Sessions:** iOS (`F3`), physical dual-authenticator revocation (`F6`), and independent external human test sessions (`Danilo` / non-Web3 user) remain honestly documented as pending in `docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md`.
- **Protocol & Audit Boundaries:** Operates strictly on **Stellar Testnet** (Trustless Work Multi-Release V2 is currently an official Testnet Beta; while on-chain `OpenZeppelin/stellar-contracts` v0.8.0 has published Stellar Security Portal audits, the client-side `smart-account-kit` TypeScript SDK has not yet completed an independent public audit; `KoyweRampAdapter` awaits partner Sandbox credentials).

---

## Part 2 — Final 2–3 Minute English Video Script (`2:45` Total · Exact Public App Sequence & Subtitles)

- **Target Duration:** **`2:45`** (strictly inside the `2:00 – 3:00` window).
- **Language & Captions:** Clear international **English (`EN`)** voiceover + exact burned-in English subtitles below.
- **Visual Rule:** **`90%+` real browser capture** on **`https://trama-full-orbit.vercel.app/`** (switching UI toggle to `EN`). Zero hype slides; every operation corresponds to real verified Stellar Testnet transactions.

### Scene-by-Scene Action Sequence & Burned-In English Subtitles

#### Scene 1 (`0:00 – 0:20` · 20s) — The Trust Gap & TRAMA Landing (`EN` + Reflector Multi-Currency)
- **Exact Actions on `https://trama-full-orbit.vercel.app/`:**
  1. Start on the live landing page in **`EN`**.
  2. Hover the top bar: switch the independent **reference currency selector** from `CLP` → `USD` → `EUR` → `BRL`, showing the live **Reflector (`SEP-40`)** pill updating instantly while settlement stays fixed in `USDC`.
  3. Highlight the three clear entry paths: **Hire a service**, **I'm a Photographer / Provider: send proposal**, and **Guided Demo (Client · Provider · Arbitrator)**.
- **Voiceover & Subtitles (`EN`):**
  > *"Independent photographers, audiovisual crews, and freelancers face the same trust gap every day: clients hesitate to wire 50 percent upfront over chat, while creators wait weeks hoping to get paid after delivering. Crypto escrows promised a fix—until they asked everyday people for wallet extensions, seed phrases, and gas tokens. Meet TRAMA: Built on Stellar. Designed for everyone."*

#### Scene 2 (`0:20 – 0:52` · 32s) — Passkey Account Creation (`Lazy Deploy`) & Photographer-Initiated Proposal
- **Exact Actions on `https://trama-full-orbit.vercel.app/nuevo?role=provider`:**
  1. Click **"I'm a Photographer / Provider: send proposal"**.
  2. Select the **Event Photography** Smart Brief template (`Milestone 1: 40% On-site venue check-in via PIN/QR` · `Milestone 2: 60% Final edited gallery via SHA-256`) and briefly pan across the reusable templates (**Audiovisual Production**, **Software Development**, **Technical & Home Services**).
  3. Click **"Create proposal & client link"** → in the authentication modal choose **"Create account with Passkey (Fingerprint / Face ID / PIN)"** → complete device biometric prompt.
  4. Point to the header chip showing the deterministic **OpenZeppelin Smart Account (`C...`)** with **`0 XLM`** (Safe Lazy Deploy: `0` on-chain transactions consumed at signup) and click **"Copy invitation link"**.
- **Voiceover & Subtitles (`EN`):**
  > *"Camila is an event photographer. She opens TRAMA, picks the Event Photography template, defines two clear milestones—on-site arrival and edited gallery delivery—and creates an account using her device Passkey. Behind the scenes, TRAMA derives her deterministic OpenZeppelin Smart Account with zero XLM and zero premature on-chain transactions, generating a direct invitation link she can send to her client."*

#### Scene 3 (`0:52 – 1:24` · 32s) — Client Acceptance & Protected `USDC` Escrow Deposit (`1-Tx Factory` + Sponsored Gas)
- **Exact Actions on `https://trama-full-orbit.vercel.app/`:**
  1. Open the agreement workspace as **Client** (either in the second Passkey browser window or launching the live **3-Role Guided Demo** on **Event Photography** for `2.50 USDC` and accepting as Provider → switching to Client).
  2. Click **"Deposit 2.50 USDC into escrow"**.
  3. Pause `3 seconds` on the **Summary before authorizing (Pre-Sign Financial Modal)** showing: `2.50 USDC` gross, `0.3%` official Trustless Work protocol fee, `0%` TRAMA fee, `2.4925 USDC` net, and **"Network fee covered by TRAMA"**.
  4. Click **"Authorize"**: watch the progress bar move to **`3. Protected Escrow` (`2.50 USDC` Protected in escrow)**.
- **Voiceover & Subtitles (`EN`):**
  > *"Her client opens the link with no browser extension installed, reviews the milestones alongside live Reflector currency references, and funds the agreement in USDC. Before authorizing, TRAMA shows the exact financial breakdown: 0.3 percent official Trustless Work protocol fee, zero percent TRAMA fee, and Stellar network gas covered by TRAMA. Confirming deploys and funds an official Trustless Work V2 escrow contract non-custodially."*

#### Scene 4 (`1:24 – 1:56` · 32s) — On-Site Check-In (`PIN/QR`), 1-Signature Payout & Digital Evidence (`SHA-256`)
- **Exact Actions in `AgreementWorkspace`:**
  1. As **Client**, click **"Reveal venue PIN & QR"** to display the `AES-256-GCM` protected 6-digit code.
  2. As **Provider**, enter the 6-digit PIN under Milestone 1 and click **"Confirm on-site Check-in (Milestone 1)"** (`s256:...` anchored on Soroban, zero PII on-chain).
  3. As **Client**, click **"Approve & release to provider (1 signature)"** → confirm the Pre-Sign release modal → Milestone 1 turns green (**`Paid · Verified receipt`**, **`0.997 USDC` net received**).
  4. As **Provider**, submit Milestone 2 deliverable summary (`120+ edited high-res photos`) and click **"Anchor deliverable evidence (Milestone 2)"**, displaying **`SHA-256 integrity verified`**.
- **Voiceover & Subtitles (`EN`):**
  > *"On event day, the client reveals an encrypted six-digit check-in code. Camila enters it on-site, anchoring proof of arrival without putting any personal data on-chain. With one signature, the client approves and releases Milestone 1—settling 0.997 USDC net straight to Camila. When editing finishes, Camila anchors a compact SHA-256 commitment of the final photo delivery."*

#### Scene 5 (`1:56 – 2:24` · 28s) — Dispute & Non-Custodial Arbitral Resolution (`50/50` Split via `resolve_dispute`)
- **Exact Actions in `AgreementWorkspace` (3-Role Guided Demo / Live Arbitrated Case):**
  1. Show what happens when a scope disagreement arises on Milestone 2 (`1.50 USDC` protected): click **"Open formal dispute"** as Client → status updates to **`Disputed · Awaiting arbiter`**.
  2. Click **"Resolve as arbitrator"** (switching to the isolated session `dispute_resolver` account).
  3. In the **Dispute Resolution Panel**, select **Option C — Partial Split (`50% / 50%`)** showing `0.74775 USDC` net to Client and `0.74775 USDC` net to Provider after the `0.3%` protocol fee → click **"Execute arbitral resolution"** and authorize in the Pre-Sign modal.
  4. Show final banner: **`100% Settled · Dispute resolved by arbiter`** (`0.00 USDC` left in escrow; `Provider net: 1.74475 USDC · Client: 0.74775 USDC`).
- **Voiceover & Subtitles (`EN`):**
  > *"And what if there's a disagreement on Milestone 2? In our Guided Demo, evaluators can also test the complete dispute lifecycle. Opening a dispute freezes the remaining funds until the designated non-custodial arbitrator reviews the anchored evidence and executes an on-chain resolution—here splitting Milestone 2 fifty-fifty down to the exact stroop, bringing the escrow balance to zero."*

#### Scene 6 (`2:24 – 2:45` · 21s) — Verifiable Digital Certificate (`PDF / JSON`) & Live Stellar Testnet Explorers
- **Exact Actions on `/acuerdos/santiago-stage-summit-4ac1f43260a14e5a`:**
  1. Click **"Digital certificate (PDF / JSON)"** in the top bar to open the **Zero-PII Digital Fulfillment & Settlement Certificate** modal (`TRAMA-CERT-TRAMA-MY7V47UI-DEEE`), showing all `7` confirmed receipts and `SHA-256` digest.
  2. Click **"Download verifiable JSON"** (or **"Print / Save PDF"**), then click **"Trustless Work Viewer"** and **"Stellar Expert (Contract)"** (`CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE`) showing live on-chain balance `0 USDC` and confirmed transactions (`74450915...` and `952bc80d...`).
  3. End on the landing page URL **`https://trama-full-orbit.vercel.app/`**.
- **Voiceover & Subtitles (`EN`):**
  > *"At any partial payout or final settlement, either party can print a PDF or download a verifiable JSON settlement certificate—with zero personal data exposed—and audit every contract and transaction directly on Trustless Work Viewer and Stellar Expert. Try the live three-role Testnet demo today at trama-full-orbit.vercel.app. TRAMA: Built on Stellar. Designed for everyone."*
