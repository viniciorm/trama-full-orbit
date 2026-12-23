# TRAMA Full Orbit — 3-Minute Evaluator Guide

**Positioning:** *TRAMA is a user-first, non-custodial platform for service agreements, verifiable milestones and protected payments on Stellar.*
**Tagline:** *Built on Stellar. Designed for everyone.*

This guide lets any **Stellar Hacks: Full Orbit** judge verify TRAMA's entire User-First lifecycle on **Stellar Testnet** in **3 minutes**—with **zero wallet browser extensions**, **zero seed phrases**, and **`0 XLM` required**.

---

## Minute 1 — Guided Dual-Role Sandbox (Live Stellar Testnet, Zero Setup)

1. Open the public candidate application (`https://trama-full-orbit.vercel.app/`, or `http://localhost:3000` locally).
2. In the top bar, confirm **`EN`** is selected and try switching the independent **reference currency selector** (`USD`, `CLP`, `EUR`, `BRL`, `MXN`, `COP`, `PEN`, `ARS`)—powered live by **Reflector (`SEP-40`)** on Soroban (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`) without altering the fixed `USDC` settlement amounts.
3. On the **"Evaluator Quick-Start · Guided Demo"** card:
   - Choose any template (**Event Photography**, **Software Development**, or **Technical & Home Services**).
   - Click **"Start Guided Demo as Client"**.
   - *(Behind the scenes, TRAMA creates an isolated server-side Testnet session with dedicated ephemeral Testnet accounts—never shared across concurrent evaluators).*
4. Use the top **`GUIDED DEMO · STELLAR TESTNET`** banner to experience both sides of the agreement:
   - Click **"Switch to Provider"** → **"Accept agreement as provider"**.
   - Click **"Switch to Client"** → **"Deposit 2.50 USDC into escrow"** → inspect the transparent Pre-Sign Financial Summary (`0.3%` official Trustless Work protocol fee, `0%` TRAMA fee, *"Network fee covered by TRAMA"*) and confirm.
   - Reveal the encrypted **6-digit organizer PIN**, switch to **Provider** to confirm **On-Site Check-in (Milestone 1)**, switch to **Client** to **Approve & Release Milestone 1 in 1 signature** (`approve_and_release_milestones`), then complete **Milestone 2 (`SHA-256` deliverable commitment)** and release the final payout.

---

## Minute 2 — Real WebAuthn Passkeys (`C...`), Lazy Deploy & Multi-Sector Smart Briefs

1. Open `/nuevo` (or click **"I'm a Provider: create a proposal"** on the landing page) in a regular browser window.
2. Explore the **6 Smart Brief Templates** running on a single generalized `2..5` milestone engine:
   - **Event Photography** (`40%` PIN/QR Check-in + `60%` Edited Gallery `SHA-256`)
   - **Software Development** (`25%` Prototype + `45%` Implementation + `30%` Handover)
   - **Technical & Home Services** (`20%` Diagnostic Visit + `50%` Execution + `30%` Signed Acceptance)
   - Plus *Audiovisual Production*, *Custom Manufacturing*, and *Custom / Open Agreement*.
3. Click **"Create proposal & client link"** and select **"Create account with Passkey (Fingerprint / Face ID / PIN)"**:
   - Authenticate with your device biometrics (Touch ID, Face ID, Windows Hello, or Android fingerprint).
   - Notice that your deterministic **OpenZeppelin Smart Account (`C...`)** is ready immediately with **`0` on-chain transactions at signup (Safe Lazy Deploy)** and **`0 XLM` balance**.
4. *(Optional 2-session test)* Open the generated invite link in an Incognito window (or connect a classic **`G...` Stellar Wallet** via **Stellar Wallets Kit v2** to test `C↔G` interoperability), claim free Testnet `USDC` in 1 click, and fund + settle the escrow via **OpenZeppelin Relayer Channels**.

---

## Minute 3 — Independent On-Chain Verification (Stellar Expert & Trustless Work Viewer)

Every agreement settled in TRAMA writes verifiable state to official **Trustless Work Multi-Release V2** contracts and **`USDC` (`SAC SEP-41`)** on Stellar Testnet—with **zero PII on-chain** (only `s256:<base64url>` salted commitments).

Click any of these live Testnet artifacts to audit directly on-chain:

| Scenario Verified on Stellar Testnet | Official TW V2 Escrow Contract | External On-Chain Explorers | Key Settled TX Hashes (Stellar Testnet) |
| :--- | :--- | :--- | :--- |
| **0. Ola 4 Candidate Photographer E2E (`C↔C`, `0%` TRAMA Fee → `0.9970000 USDC` Net)**<br>Client `CDQLLO...Q6UM6` ↔ Photographer `CAFGZE...SEZYM` | `CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY` | [Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) | • **1-Tx Factory Deploy + Fund:** [`4f5f7c03...e54a5a1`](https://stellar.expert/explorer/testnet/tx/4f5f7c03ea02fb0db4e599630f1ece5f8dd0cf7a6ec7aa0ad82ba2386e54a5a1)<br>• **PIN Check-in (M1):** [`f4200871...ffb92ed`](https://stellar.expert/explorer/testnet/tx/f42008713b212e96fd7103e130ba3c706d7c0715d2c1e9bcb56448930ffb92ed)<br>• **1-Sig Approve & Release M1 (`0.3988 USDC`):** [`3514504c...1149ddd`](https://stellar.expert/explorer/testnet/tx/3514504c46deed054165d5ec2d6b0652020cb5a1cf7da1d97e20cff531149ddd)<br>• **`SHA-256` Evidence (M2):** [`8e590710...7d1efa9`](https://stellar.expert/explorer/testnet/tx/8e590710df9b3d37279502772f86760adb6782492754b1285a7dcbcec7d1efa9)<br>• **1-Sig Approve & Release M2 (`0.5982 USDC`):** [`817560a6...e4c9c2`](https://stellar.expert/explorer/testnet/tx/817560a66b5706cb68e1537bff1e2ec5bca976570346bd45a8de2e7c1fe4c9c2) |
| **1. Photographer Passkey-to-Passkey (`C↔C`, `0 XLM` User Balance)**<br>Client `CAIFKA...O46BT` ↔ Photographer `CBIV5I...4VTKT` | `CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS` | [Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) | • **1-Tx Factory Deploy + Fund:** [`cd7f4ec0...30662eb`](https://stellar.expert/explorer/testnet/tx/cd7f4ec08bfb213e2bf87858800ec82e34b36f35df48bc24246e50abb30662eb)<br>• **PIN Check-in (M1):** [`eabd1b68...f6b04d2`](https://stellar.expert/explorer/testnet/tx/eabd1b6812ab4c10dbe48794326aad36f9ecb17e9b9b77e57656f6457f6b04d2)<br>• **1-Sig Approve & Release M1:** [`9ffc2878...e4791ab`](https://stellar.expert/explorer/testnet/tx/9ffc287831eac93f5c27d10b3af0deda3ceb4242b06b4c26150ce1d3ae4791ab)<br>• **`SHA-256` Evidence (M2):** [`3350dfb8...55f7be7`](https://stellar.expert/explorer/testnet/tx/3350dfb82cc61f557f4ff657c6a5055ca924a728d9039d35ccc4e45f055f7be7)<br>• **1-Sig Approve & Release M2:** [`e4d51480...eed6b80`](https://stellar.expert/explorer/testnet/tx/e4d51480035851cbe69375898820f821c25be18dfadc638fc840e853feed6b80) |
| **2. Software Development Template (3 Milestones + Bilateral Deadline Extension)** | `CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM` | [Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM) | • **Fund (`3.00 USDC`):** [`4867d0fe...4dbb933`](https://stellar.expert/explorer/testnet/tx/4867d0fe0c2f2ab63d3b29deec8210147ed468faa3bf234134186b3244dbb933)<br>• **Release M1 / M2 / M3:** [`306e51ca...d7e3121`](https://stellar.expert/explorer/testnet/tx/306e51cad1a6d1ce2c093f9a311d5394fa1a256d0a6f2875661796820d7e3121) · [`70fb3eb1...ef70afb`](https://stellar.expert/explorer/testnet/tx/70fb3eb14bad0275329be9cb9650666f3470a777ff709740f266d7253ef70afb) · [`f2d2ee41...dc14a6b`](https://stellar.expert/explorer/testnet/tx/f2d2ee410f26f87afa705fd1c5eb25247b0a17533c98e8572413f989edc14a6b) |
| **3. Technical Services (3 Milestones + Official TW V2 Dispute & Arbiter Refund)** | `CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM` | [Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM) | • **Open Dispute (`dispute_milestone`):** [`f38c3146...24dea7a`](https://stellar.expert/explorer/testnet/tx/f38c3146ab9b775db981fcf6868a6ef99709d91de56c2ceb3b3718b1f24dea7a)<br>• **Arbiter Resolution (`resolve_dispute`):** [`239504d8...d8bcb35`](https://stellar.expert/explorer/testnet/tx/239504d8397c3bfed959f1ee32884b255e1d2eb75815310a3f648c165d8bcb35) |
| **4. Guided Evaluator Demo Escrow (1-Click Dual-Role Session)** | `CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A` | [Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A) | • **Fund:** [`dc4c5322...52fd659`](https://stellar.expert/explorer/testnet/tx/dc4c532298afec3f606323183c2fffacab8d276fb32f1272b0cce826952fd659)<br>• **Final Settlement:** [`bbdf4d15...586613`](https://stellar.expert/explorer/testnet/tx/bbdf4d153358acff647dbfa736b93a100e1d522358821f69956d029a7f586613) |

For deeper forensic documentation—including the full Soroban XDR fee & refund audit (`TRAMA-SOROBAN-COST-AUDIT.md`), `G↔C` compatibility matrix, and security hardening dossier—see [`docs/evidence/`](./evidence/README.md).
