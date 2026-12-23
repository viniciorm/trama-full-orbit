# TRAMA Full Orbit — DoraHacks Submission Pack & Demo Video Storyboard

Este documento entrega listos para revisión los **textos definitivos en inglés para DoraHacks** (Sección 9) y el **guion narrativo, storyboard escena por escena, lista de capturas reales y subtítulos en inglés** para el nuevo video demostrativo (Sección 11).

> **Regla de control (Secciones 11 y 13):**
> - **No se genera todavía el video definitivo** (se grabará en la **Ola 4C** utilizando exclusivamente el despliegue independiente `https://trama-full-orbit.vercel.app/` una vez validado).
> - **No se envía automáticamente ninguna postulación a DoraHacks.**

---

## Parte 1 — Campos Definitivos de Postulación en DoraHacks (English)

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

### 5. Elevator Pitch (Short Description — <= 280 chars)
`User-first service agreements, field verification (PIN/QR + SHA-256), and non-custodial milestone escrows on Stellar. Sign with device Passkeys (OpenZeppelin Smart Accounts), operate with 0 XLM via sponsored gas, and settle in USDC via official Trustless Work V2 contracts.`

### 6. Full BUIDL Description (Ready to Paste on DoraHacks)

#### The Problem
Independent professionals, creative crews, software freelancers, and technical contractors across Latin America and global markets lose deals and income every day to a bilateral trust gap: clients hesitate to wire 50% upfront to someone over chat, while service providers routinely face 30–90 day payment delays, scope disputes, or non-payment after delivering their work. Existing crypto escrow tools solve custody on paper, but require browser wallet extensions, seed phrases, manual `XLM` gas funding, and raw cryptographic jargon—stopping non-Web3 professionals at step one.

#### Our Solution: TRAMA (`v0.3.0-full-orbit`)
**TRAMA is a user-first, non-custodial platform for service agreements, verifiable milestones and protected payments on Stellar.**
*Built on Stellar. Designed for everyone.*

With TRAMA, a photographer, software developer, or field technician can draft a structured proposal in 60 seconds, sign in with their phone's fingerprint or Face ID (**WebAuthn Passkeys + OpenZeppelin Smart Accounts `C...`**), share an invite link, and get paid milestone-by-milestone in **`USDC` (`SAC SEP-41`)**—with **zero browser extensions, zero seed phrases, and `0 XLM` required from the user**.

#### How It Works (User-First Flow)
1. **Pick a Smart Brief Template (Bidirectional):** Either the client or the service provider initiates an agreement using a reusable multi-milestone engine—starting with **Event Photography**, **Software Development**, and **Technical & Home Services** (plus Audiovisual Production, Custom Manufacturing, and Open Scope).
2. **Passkey Onboarding with Safe Lazy Deploy:** Users authenticate via native device biometrics (`secp256r1` WebAuthn). TRAMA derives their deterministic OpenZeppelin Smart Account (`C...`) immediately with **`0` on-chain transactions at signup**, deploying the contract on-demand only when their first financial action occurs. Classic Stellar wallets (`G...` via **Stellar Wallets Kit v2**) remain 100% interoperable (`C↔C`, `C↔G`, `G↔C`, `G↔G`).
3. **1-Tx Non-Custodial Escrow via Official Trustless Work V2:** Funds lock directly inside an official **Trustless Work Multi-Release V2** contract deployed atomically via the official TW V2 Factory (`deploy_multi_release_escrow`), settled in **`USDC` (`SAC SEP-41`)** with live read-only local currency references across **8 currencies (`CLP, USD, EUR, ARS, BRL, MXN, COP, PEN`)** via **Reflector (`SEP-40`)**.
4. **Zero-PII Verifiable Milestones:** On-site arrival is verified via `AES-256-GCM` protected **PIN / QR check-in**, while digital deliverables anchor compact salted **`SHA-256` commitments (`s256:<base64url>`)** on Soroban—keeping personal data, photos, and private files strictly off-chain.
5. **1-Signature Approve & Release with Sponsored Gas:** The client reviews a clear financial summary (`0.3%` official Trustless Work protocol fee, `0%` TRAMA fee, *"Network fee covered by TRAMA"*) and authorizes `approve_and_release_milestones` in a single Passkey touch. **OpenZeppelin Relayer Channels** (backed by TRAMA's `Pool A/B/C` Never-Strand-Funded-Escrow budget engine and FeeBump failover) sponsors the Soroban transaction.

#### Try It in 3 Minutes (No Wallet Installation Required)
- **Guided Evaluator Demo (1-Click Dual-Role Sandbox):** Launch a live Stellar Testnet agreement from the landing page and switch seamlessly between **Client** and **Provider** in English or Spanish.
- **Full Passkey-to-Passkey Experience:** Open TRAMA on two independent browser sessions or devices, create a Passkey in seconds, claim free Testnet `USDC` in one click, and verify every receipt on **Stellar Expert** and **Trustless Work Viewer**.

#### Provenance, Baseline & What Was Built Specifically During *Stellar Hacks: Full Orbit*
In full transparency, **TRAMA Full Orbit (`v0.3.0-full-orbit`)** is an independent evolution of our earlier regional prototype [`viniciorm/trama-stellar`](https://github.com/viniciorm/trama-stellar) (frozen untouched at tag `v0.2.0-testnet`, commit `2fd3b0c36858a22abc80e44d21d60acb4938aeec`, which only supported classic `G...` browser wallets, a fixed 2-milestone event form in Spanish/CLP, and REST-only escrow calls).

**100% of the following capabilities were engineered and verified during *Stellar Hacks: Full Orbit*:**
- **WebAuthn Passkeys & OpenZeppelin Smart Accounts (`C...`):** `PasskeySmartAccountAdapter` (`smart-account-kit@0.11.1`, OZ `stellar-accounts` v0.8.0), Safe Lazy Deploy (`autoSubmit: false`), Soroban RPC `getLedgerEntries` provenance & live `ContextRule` verification, multi-device recovery, backup Passkey registration, and on-chain credential revocation.
- **Direct Soroban RPC + Hybrid Trustless Work V2 Interoperability:** Full `C↔C`, `C↔G`, `G↔C`, and `G↔G` support over official TW V2 contracts (`CAP-0071-02` `sorobanCredentialsAddressV2`), 1-tx Official TW V2 Factory deployment, milestone disputes (`dispute_milestone`), and non-custodial external arbiter resolution (`resolve_dispute`).
- **Gas Sponsorship & Economic Sustainability (`Pool A/B/C`):** Non-custodial `/api/relayer` firewall integrated with **OpenZeppelin Relayer Channels** + deterministic `FeeBump` failover, cutting measured Testnet cycle costs by **~42%** (`0.138 XLM` measured Testnet / `~$0.0056 USD` modeled Mainnet per 2-milestone Passkey agreement) while reserving guaranteed exit gas (`Pool C`) for every funded escrow.
- **Multi-Sector Product Experience:** Generalized `2..5` milestone engine with **6 Smart Brief Templates**, **1-Click Guided Evaluator Demo**, complete **English & Spanish (`ES/EN`)** localization, **8 live Reflector (`SEP-40`) reference currencies**, bilateral off-chain deadline extensions, `SEC-01..SEC-05` security hardening, and decoupled **`KoyweRampAdapter` (`RampPort`)** architecture for LatAm fiat rails.

#### Capability Status Matrix (Verified vs. Candidate vs. Pending)

| Capability | Status | Verification Scope |
| :--- | :--- | :--- |
| Official Trustless Work Multi-Release V2 + 1-Tx Factory (`USDC SAC`) | **Verified on Stellar Testnet** | Live Testnet contracts & full TX hashes across all 4 `G/C` combinations |
| WebAuthn Passkeys + OpenZeppelin Smart Accounts (`C...`) + Lazy Deploy | **Verified in Candidate (`v0.3.0-full-orbit`)** | Virtual P-256 authenticator Testnet E2E verified; physical device matrix executed in Ola 4B |
| `0 XLM` Gas Sponsorship (OZ Relayer Channels + `Pool A/B/C` + Failover) | **Verified on Stellar Testnet** | Live sponsored `C...` transactions with `0 XLM` user balance & `Pool C` reservation ledger |
| Guided Evaluator Demo (Dual-Role) + 6 Smart Brief Templates + `ES/EN` + 8 Reflector FX pairs | **Verified on Stellar Testnet** | Browser-verified (`320px–1280px`) + live Soroban RPC oracle & escrow receipts |
| `KoyweRampAdapter` (`CLP/ARS/BRL/MXN/COP/PEN ↔ USDC Stellar`) | **Pending Sandbox Credentials** | Decoupled behind `RampPort`; disabled honestly in UI until Koywe Sandbox credentials & `C...` memo reconciliation are active |
| Stellar Mainnet Commercial Deployment & Institutional Multisig Arbiter | **Roadmap (Post-Hackathon)** | Modeled economically in `TRAMA-SOROBAN-COST-AUDIT.md`; current release operates strictly on Stellar Testnet |

---

## Parte 2 — Guion Narrativo, Storyboard y Lista de Capturas del Nuevo Video (Sección 11)

- **Duración objetivo:** `2:35 – 2:50` (máximo 3:00 min).
- **Idioma de pantalla, locución y subtítulos quemados/SRT:** **Inglés (`EN`)** internacional claro.
- **Distribución visual:** **`> 80%` producto real funcionando en navegador** sobre `https://trama-full-orbit.vercel.app/` (desktop + vista móvil del fotógrafo en terreno). Sin diapositivas de relleno enumerando logos.
- **Eje narrativo:** **Camila** (fotógrafa independiente de eventos) y **Daniel** (productor de un festival cultural) necesitan cerrar un servicio por `250 USDC` (demostrado en Testnet con montos verificables y referencia local en vivo) sin arriesgar anticipos por chat ni lidiar con extensiones cripto o compra de `XLM`.

### Storyboard Escena por Escena y Subtítulos en Inglés

| Escena y Tiempo | Qué se ve en pantalla (Captura real requerida) | Locución / Subtítulos en Inglés (`EN`) | Qué demuestra al jurado |
| :--- | :--- | :--- | :--- |
| **Escena 1 — El problema real de confianza**<br>`0:00 – 0:20` (20s) | Apertura rápida (8s) mostrando el dilema clásico (anticipo riesgoso vs. pago a 60 días), transición inmediata a la portada de **TRAMA** en inglés (`https://trama-full-orbit.vercel.app/`) con el selector `EN` y selector independiente de moneda (`USD / CLP / EUR / BRL`). | *"Every day, independent professionals like event photographers face the same trust gap: clients hesitate to pay upfront over chat, while creators wait weeks hoping to get paid after delivering. Blockchain escrows promised a fix—until they asked regular people for browser extensions, seed phrases, and gas tokens. Meet TRAMA: Built on Stellar. Designed for everyone."* | Problema humano claro + propuesta de valor inmediata sin jerga cripto. |
| **Escena 2 — Camila crea la propuesta y accede con Passkey (Lazy Deploy)**<br>`0:20 – 0:50` (30s) | Vista móvil (`390px`) de Camila pulsando **"I'm a Provider: create a proposal"** → plantilla **Event Photography** (Hito 1 `40%` On-Site Check-in PIN/QR, Hito 2 `60%` Edited Photo Gallery `SHA-256`) → muestra el desglose limpio (`0.3%` protocol fee, `0%` TRAMA fee, *"Network fee covered by TRAMA"`). Al crear, aparece el modal **Create account with Passkey** → biometría nativa → enlace de invitación copiado. | *"Camila is a photographer. From her phone, she picks the Event Photography template, defines two clear milestones—on-site arrival and final gallery delivery—and signs in with a Passkey using her fingerprint. Behind the scenes, TRAMA derives her deterministic OpenZeppelin Smart Account with zero XLM and zero premature on-chain cost, and generates a shareable invite link."* | Originación desde el fotógrafo + WebAuthn Passkey real + Lazy Deploy seguro. |
| **Escena 3 — Daniel acepta y protege el pago en 1 firma**<br>`0:50 – 1:25` (35s) | Vista desktop de Daniel abriendo el enlace de Camila, cambiando la referencia visual de moneda (`CLP` ↔ `EUR` vía Reflector sin alterar los `USDC` pactados), accediendo con su propia Passkey, obteniendo `USDC` Testnet de prueba y pulsando **"Deposit USDC into escrow"**. Primer plano del **Pre-Sign Financial Summary Modal** antes de autorizar con Passkey → barra de progreso financiera pasa a **Protected in Escrow**. | *"Her client, Daniel, opens the link on his laptop—no wallet extension installed. He checks the live local currency reference powered by Reflector, authenticates with his Passkey, and funds the agreement in USDC. In a single sponsored transaction, TRAMA deploys the official Trustless Work V2 escrow contract and locks the budget non-custodially—while covering the Stellar network fee."* | Interacción entre dos sesiones independientes + transparencia previa a la firma + Factory oficial TW V2 + patrocinio `0 XLM`. |
| **Escena 4 — Hito 1 en terreno (PIN/QR) y primera liberación**<br>`1:25 – 1:55` (30s) | Pantalla dividida (`Split-screen`): Daniel pulsa **"Reveal organizer PIN & QR code"**; Camila ingresa el PIN de 6 dígitos en su celular y confirma su **Check-in**. En tiempo real, Daniel ve el Hito 1 verificado y pulsa **"Approve & release to provider (1 signature)"** confirmando que comprende la transferencia inmediata → el saldo `USDC` de Camila sube instantáneamente. | *"On event day, Daniel reveals the encrypted 6-digit check-in code. Camila enters it on-site, anchoring proof of arrival without putting any personal data on-chain. Daniel approves and releases Milestone 1 in a single Passkey touch—and 40 percent settles straight into Camila's account."* | Verificación presencial real sin PII on-chain + `approve_and_release_milestones` en 1 firma. |
| **Escena 5 — Hito 2 (`SHA-256`), liquidación final y comprobantes on-chain**<br>`1:55 – 2:20` (25s) | Camila registra la entrega de la galería editada (`Seal SHA-256 evidence`), Daniel libera el `60%` restante, el acuerdo pasa a **100% Completed** (`0.00 USDC` restante en escrow, `99.7%` neto recibido tras el `0.3%` oficial de Trustless Work) y se abre la pestaña **Receipts & transactions** haciendo clic en **Trustless Work Viewer** y **Stellar Expert**. | *"Once the edited photos are ready, Camila seals a compact SHA-256 commitment of the delivery, and Daniel releases the final payment. Every step leaves a permanent, verifiable receipt on Stellar Expert and the official Trustless Work Viewer."* | Liquidación completa verificable on-chain + reconciliación transparente de comisiones. |
| **Escena 6 — Motor multisectorial y Demo Guiada para evaluadores**<br>`2:20 – 2:45` (25s) | Recorrido ágil por `/nuevo` cambiando entre las plantillas **Software Development** (3 hitos) y **Technical & Home Services** (3 hitos), seguido de la portada pulsando **"Evaluator Quick-Start · Guided Demo"** y el botón **"Switch to Provider / Switch to Client"**, cerrando con el logo de TRAMA y URL `trama-full-orbit.vercel.app`. | *"And photography is just the beginning. The exact same non-custodial milestone engine powers software development, technical field services, audiovisual production, and custom manufacturing—while still interoperating seamlessly with classic Stellar wallets. Judges can test the entire live Testnet lifecycle right now in three minutes using our one-click Guided Demo. TRAMA: Built on Stellar. Designed for everyone."* | Escalabilidad multisectorial + facilidad inmediata de prueba para el jurado internacional. |

### Lista de Capturas Reales a Grabar en Ola 4C (Sobre `https://trama-full-orbit.vercel.app/`)

1. **CAP-01:** Portada en inglés (`EN`) mostrando hero, tarjeta **Guided Evaluator Demo** y selectores independientes `ES | EN` + `8 divisas Reflector`.
2. **CAP-02:** Creación de acuerdo móvil (`390x844`) desde `/nuevo?role=provider` con plantilla **Event Photography** y resumen neto exacto (`0.997 USDC` por cada `1.00 USDC`).
3. **CAP-03:** Diálogo nativo del sistema operativo creando/autorizando una **Passkey** real sobre el dominio `trama-full-orbit.vercel.app`.
4. **CAP-04:** Modal de **Confirmación Financiera Pre-Firma** destacando monto en custodia, comisión `0.3%` Trustless Work, `0%` TRAMA y *"Network fee covered by TRAMA"*.
5. **CAP-05:** Vista dividida móvil/desktop del **Check-in presencial con PIN/QR** y liberación del Hito 1 en una sola firma.
6. **CAP-06:** Sello `SHA-256` del Hito 2, barra financiera **100% Settled**, saldo `USDC` acreditado en la Smart Account `C...` del fotógrafo y recibo abierto en **Trustless Work Viewer** + **Stellar Expert**.
7. **CAP-07:** Selector de **Smart Brief Templates** (`Event Photography`, `Software Development`, `Technical & Home Services`) y barra superior **Guided Demo** alternando `Client ↔ Provider`.
