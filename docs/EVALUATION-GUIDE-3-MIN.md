# TRAMA Full Orbit — 3-Minute Evaluator Guide (`v0.3.5-full-orbit`)

**Positioning:** *TRAMA is a user-first, non-custodial platform for service agreements, verifiable milestones and protected payments on Stellar.*  
**Tagline:** *TRAMA — Trust in Every Milestone. · Built on Stellar. Designed for everyone.*  
**Demo Video (`1:56` EN):** https://youtu.be/NnNQRZPsFJM

This guide lets any **Stellar Hacks: Full Orbit** judge verify TRAMA's entire User-First lifecycle on **Stellar Testnet** in **3 minutes**—with **zero wallet browser extensions**, **zero seed phrases**, **`0 XLM` required**, and instant switching between **Simple Mode** (everyday non-Web3 view) and **Audit · Web3 Mode** (`?view=advanced`).

---

## Minute 1 — 3-Role Guided Sandbox (`Client · Provider · Arbitrator`, Live Stellar Testnet)

1. Open the public application: **https://trama-full-orbit.vercel.app/** (or `http://localhost:3000` locally).
2. In the top bar, select **`EN`** and switch the independent **reference currency selector** (`USD`, `CLP`, `EUR`, `BRL`, `MXN`, `COP`, `PEN`, `ARS`)—powered live by **Reflector (`SEP-40`)** (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`) without altering the binding `USDC` settlement amounts. You can also toggle **`Simple`** vs. **`Audit · Web3`** (`?view=advanced`) at any time.
3. Click **"Try guided demo without registration"** in the Hero (or scroll to **"No-Signup Guided Demo · 3 isolated roles"**):
   - Choose a template (**Event Photography**, **Software Development**, or **Technical & Home Services**).
   - Click **"Start Guided Demo as Client"**.
   - *(TRAMA provisions three isolated per-session Stellar Testnet accounts server-side—Client, Provider, and `dispute_resolver` Arbitrator—with zero private keys in the browser and zero cross-session sharing).*
4. Use the top **`GUIDED DEMO · STELLAR TESTNET`** bar to experience the full lifecycle, including disputes and verifiable certificates:
   - Switch to **Provider** → **"Accept agreement as provider"**.
   - Switch to **Client** → **"Deposit 2.50 USDC into escrow"** → review the Pre-Sign Financial Summary (`0.3%` official Trustless Work fee, `0%` TRAMA fee, *"Network fee covered by TRAMA"*) and authorize.
   - Reveal the encrypted **6-digit organizer PIN**, switch to **Provider** to confirm **On-Site Check-in (Milestone 1)**, then switch to **Client** to **Approve & Release Milestone 1 in 1 signature** (`approve_and_release_milestones`).
   - *(Optional Arbitration & Certificate Check)* After submitting **Milestone 2 (`SHA-256` deliverable)**, open a dispute and click **"Resolve as arbitrator"** to test `resolve_dispute` (100% refund, 100% payout, or partial split), then click **"Digital certificate (PDF / JSON)"** to print or download the Zero-PII settlement receipt.

---

## Minute 2 — Real WebAuthn Passkeys (`C...`), Safe Lazy Deploy & Reusable Smart Briefs

1. Open `/nuevo?role=provider` (or click **"I want to offer my services"** on the landing page).
2. Explore the **6 Smart Brief Templates** running on a single generalized `2..5` milestone engine:
   - **Event Photography** (`40%` PIN/QR Check-in + `60%` Edited Gallery `SHA-256`)
   - **Software Development** (`30%` Prototype + `40%` Core MVP + `30%` Handover `SHA-256`)
   - **Technical & Home Services** (`25%` Diagnostic Visit PIN/QR + `50%` Execution `SHA-256` + `25%` Client Sign-off PIN/QR)
   - **Audiovisual Production** (`35%` On-location Shoot PIN/QR + `35%` Rough Cut `SHA-256` + `30%` Final 4K Master `SHA-256`)
   - **Custom Manufacturing** (`40%` Sample/CAD `SHA-256` + `35%` Batch Build `SHA-256` + `25%` Delivery PIN/QR)
   - **Custom / Open Agreement** (`2..5` milestones summing to `100%`)
3. Create a proposal and select **"Create account with Passkey (Fingerprint / Face ID / PIN)"**:
   - Authenticate with your device biometrics (`secp256r1` WebAuthn).
   - Your deterministic **OpenZeppelin Smart Account (`C...`)** is ready immediately with **`0` on-chain transactions at signup (Safe Lazy Deploy)** and **`0 XLM` balance**.
4. *(Optional 2-session test)* Open the invite link in a second browser/device (or connect a classic **`G...` Stellar Wallet** via **Stellar Wallets Kit v2** to test `C↔G` interoperability), claim free Testnet `USDC` in 1 click, and settle via **OpenZeppelin Relayer Channels**.

---

## Minute 3 — Independent On-Chain Verification (Stellar Expert & Trustless Work Viewer)

Every settled agreement writes verifiable state to official **Trustless Work Multi-Release V2** contracts (`tw_new_multi_release_escrow`) and **`USDC` (`SAC SEP-41`)** on Stellar Testnet—with **zero PII on-chain** (`s256:<base64url>` commitments).

| Verified Full Orbit Testnet Scenario (`v0.3.0`–`v0.3.5`) | Verification Method | Official TW V2 Contract | External Explorers & Key Settled TX Hashes |
| :--- | :--- | :--- | :--- |
| **0B. External `C...` Passkey Arbitrator + Lazy Deploy 50/50 Resolution (`1.00 USDC` → `0.00 USDC` left, `D4`)** | Live Soroban Testnet E2E (`29–30 Dec 2026`) | `CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D` & `CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE` | [TW Viewer (`CAAV2ODC...`)](https://viewer.trustlesswork.com/testnet/v2/CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D) · [TW Viewer (`CBB3QH27...`)](https://viewer.trustlesswork.com/testnet/v2/CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE) · [Resolve TX (`797018b2...`)](https://stellar.expert/explorer/testnet/tx/797018b2d30e2e950672e57b55b484bc44e87f702472dc2a4edfe9cdeeae5fe8) |
| **0A. Real Multi-Device Passkey Photographer Agreement (`C↔C`, `1.00 USDC` → `0.9970 USDC` net, `0.00 USDC` left, 7 Receipts)**<br>[Open Live Agreement & Certificate](https://trama-full-orbit.vercel.app/acuerdos/encuentro-escenico-santiago-123ad8a2a5a0850d) · [Watch 1:56 Demo Video](https://youtu.be/NnNQRZPsFJM) | Developer Manual Walkthrough on Windows PC + Android Device (`28–29 Dec 2026`) | `CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF)<br>• Client (`C...`): `CA6POHFMYTBLIIS5A4GZ6UGTCMWYIAJP5XQCGD43KGOPEWBK22XZRBDT`<br>• Provider (`C...`): `CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ` |
| **0. 3-Role Event Photography + 50/50 Arbitrator Split (`0%` TRAMA Fee, `2.50 USDC` → `0.00 USDC` left, 7 Receipts)**<br>[Open Live Agreement & Certificate](https://trama-full-orbit.vercel.app/acuerdos/santiago-stage-summit-4ac1f43260a14e5a) | AI-Agent Browser Walkthroughs (`28 & 30 Dec 2026`) | `CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE` & `CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG` | [TW Viewer (`CDKE2TPW...`)](https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE) · [TW Viewer (`CD6VV4SH...`)](https://viewer.trustlesswork.com/testnet/v2/CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG)<br>• **Factory Deploy:** [`525448b0...60000384`](https://stellar.expert/explorer/testnet/tx/525448b0e58a01787fae098c0f9bbbed5526398352a29add5abb58b160000384)<br>• **Fund (`2.50 USDC`):** [`74450915...2a671427`](https://stellar.expert/explorer/testnet/tx/74450915ce865723f6492e4dc4010e51eddc7adf376cd88e7e15d0fe2a671427)<br>• **1-Sig Release M1 (`0.997 USDC` net):** [`ad222105...acdc7b7d`](https://stellar.expert/explorer/testnet/tx/ad22210583b5fd0167e9835066efccc011b875c377a400bf95456c60acdc7b7d)<br>• **Arbiter 50/50 Split M2 (`0.74775` + `0.74775 USDC` net):** [`952bc80d...3b86b3405`](https://stellar.expert/explorer/testnet/tx/952bc80d456131880cf414c12844de5d094ac5cd28f2b80d02c89d23b86b3405) & [`3c33682b...c8128074`](https://stellar.expert/explorer/testnet/tx/3c33682baf39cd6b0f0a3908d9299aff31c91c089c957cad5e6eb664c8128074) |
| **1. Photographer Passkey-to-Passkey (`C↔C`, `0%` TRAMA Fee → `0.9970000 USDC` Net)**<br>Client `CDQLLO...Q6UM6` ↔ Photographer `CAFGZE...SEZYM` | Virtual P-256 Automated Testnet E2E | `CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY)<br>• **Fund:** [`4f5f7c03...e54a5a1`](https://stellar.expert/explorer/testnet/tx/4f5f7c03ea02fb0db4e599630f1ece5f8dd0cf7a6ec7aa0ad82ba2386e54a5a1) · **PIN Check-in:** [`f4200871...ffb92ed`](https://stellar.expert/explorer/testnet/tx/f42008713b212e96fd7103e130ba3c706d7c0715d2c1e9bcb56448930ffb92ed)<br>• **Release M1 (`0.3988 USDC`):** [`3514504c...1149ddd`](https://stellar.expert/explorer/testnet/tx/3514504c46deed054165d5ec2d6b0652020cb5a1cf7da1d97e20cff531149ddd) · **Release M2 (`0.5982 USDC`):** [`817560a6...e4c9c2`](https://stellar.expert/explorer/testnet/tx/817560a66b5706cb68e1537bff1e2ec5bca976570346bd45a8de2e7c1fe4c9c2) |
| **2. Photographer Passkey-to-Passkey (`C↔C`, `0 XLM` User Balance)** | Virtual P-256 Automated Testnet E2E | `CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS) |
| **3. Software Development (3 Milestones + Bilateral Deadline Extension)** | Automated Testnet E2E | `CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM) |
| **4. Technical Services (3 Milestones + Dispute & Arbiter Refund)** | Automated Testnet E2E | `CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM` | [TW Viewer](https://viewer.trustlesswork.com/testnet/v2/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM) |

For deeper forensic documentation—including the full Soroban XDR fee & refund audit ([`TRAMA-SOROBAN-COST-AUDIT.md`](./evidence/TRAMA-SOROBAN-COST-AUDIT.md)), `G↔C` compatibility matrix ([`TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md`](./architecture/TRUSTLESS-WORK-V2-COMPATIBILITY-MATRIX.md)), and separated baseline vs. Full Orbit evidence dossier—see [`docs/evidence/README.md`](./evidence/README.md).
