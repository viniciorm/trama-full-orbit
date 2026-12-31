# ARCHITECTURE.md — Arquitectura Hexagonal User-First (`v0.3.6-full-orbit`)

## 1. Diseño Modular Hexagonal (Ports & Adapters)

TRAMA implementa un **Monolito Modular Hexagonal** en **Next.js 15 (App Router) + React 19 + TypeScript**, respaldado por **PostgreSQL 16 + Drizzle ORM** y **Stellar Testnet** (Protocolo 30).

```mermaid
flowchart TD
    subgraph UI["Frontend Mobile-First (ES/EN + 8 Divisas Reflector)"]
        LAND["Landing · Demo Guiada 3 Roles · Casos Auditables"]
        NEW["Smart Briefs (6 Plantillas · 2..5 Hitos · Originación Bidireccional)"]
        TRACK["Workspace · Modal Pre-Firma · Arbitraje · Certificado PDF/JSON"]
    end

    subgraph Core["Dominio y Servicios (/src/core)"]
        SM["Máquina de Estados + Reglas de Rol e Idempotencia"]
        FEE["Reconciliación Exacta en Stroops (0.3% TW · 0% TRAMA)"]
        CERT["Comprobante Digital Verificable (Cero PII · Digest SHA-256)"]
    end

    subgraph Ports["Puertos (/src/core/ports)"]
        WP["WalletAuthPort"]
        EP["EscrowPort"]
        FP["FxRatePort (Solo lectura)"]
        RP["RampPort (Desacoplado)"]
    end

    subgraph Infra["Adaptadores (/src/adapters & /src/db)"]
        COMP["CompositeWalletAuthAdapter\n1) PasskeySmartAccountAdapter (smart-account-kit v0.11.1 · OZ v0.8.0 C...)\n2) StellarWalletsKitV2Adapter (Wallets clásicas G...)\n3) TestnetSandboxWalletAdapter (Demo Guiada aislada: Cliente/Prestador/Árbitro)"]
        TW["HybridTrustlessWorkV2Adapter\n• SDK/REST V2 (@trustless-work/escrow-js) para G↔G compatibles\n• Soroban RPC directo + Factory oficial TW V2 (tw_new_multi_release_escrow) para C... y disputas"]
        REL["OZ Relayer Channels + Pool A/B/C Guard + Tolerancia Dinámica 3 Niveles + FeeBump Failover"]
        REF["ReflectorSep40Adapter (8 divisas en vivo)"]
        KOY["KoyweRampAdapter (CLP/LatAm · pendiente credenciales Sandbox)"]
        DB[("PostgreSQL 16 (Neon trama-full-orbit-db)\nagreements · milestones · evidence_records · escrow_transactions\nregistered_smart_accounts · sponsorship_reservations · egress_vouchers")]
    end

    UI --> Core
    UI --> WP
    WP --> COMP
    Core --> DB
    Core --> EP
    Core --> FP
    Core -.-> RP
    EP --> TW
    TW --> REL
    FP --> REF
    RP --> KOY
```

---

## 2. Invariantes Arquitectónicos y de Seguridad (`v0.3.6-full-orbit`)

1. **No-Custodialidad y Autoridad On-Chain:** Ninguna llave privada de usuario transita ni se almacena en el servidor. PostgreSQL actúa únicamente como registro auxiliar de metadatos y archivo permanente de recibos (`> 7 días` de retención de Soroban RPC); la titularidad de cada Smart Account `C...` se verifica directamente contra `getLedgerEntries` en Soroban RPC (`OZ_SMART_ACCOUNT_WASM_V080` + verificador oficial `secp256r1` `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`), manteniendo intactas `assertAcceptedCode`, `verifyWalletBirth` y `readContextRule` en reconexiones de 1 solo prompt (`fresh: true`).
2. **Safe Lazy Deploy (`autoSubmit: false`):** El registro con Passkey deriva determinísticamente la dirección `C...` (`salt == SHA-256(credentialId)`) con **`0` transacciones on-chain**, desplegando Just-In-Time únicamente cuando se verifica respaldo real en `USDC` y reserva en `Pool C`, e hidratando `birthConstructorArgsHash` tras el registro verificado para evitar dobles prompts antes de firmar.
3. **Política Diferenciada de Confirmación Pre-Firma y Doble Barrera en Transferencias `USDC` (`v0.3.6`):**
   - `requiresExplicitPreSignModal(operationType)` omite modales `0 USDC` redundantes únicamente en anclajes probatorios (`milestone_checkin` y `milestone_evidence`) manteniendo sus firmas criptográficas `require_auth()`, y exige resumen financiero explícito en todo movimiento, aprobación, disputa o retiro de fondos.
   - En transferencias salientes patrocinadas (`USDC_SAC.transfer`), `GET /api/relayer?action=preflight_usdc_egress` actúa como filtro preventivo antes de WebAuthn (`0` prompts desperdiciados), mientras que `POST /api/relayer` (`validateRelayerFuncAndAuthFirewall` + `sponsorAndSubmitFuncAuth`) revalida autoritativamente estructura XDR, `to !== from`, coincidencia exacta de destinatario y `stroops` en `rootInvocation`, `OZ_SMART_ACCOUNT_WASM_V080` en vivo, trustline `USDC` de destinatarios `G...`, deduplicación en vuelo y consumo atómico de `egress_vouchers` (acreditados de forma idempotente por `tx_hash` al fondear o liquidar acuerdos reales, con tope `<= 6`).
4. **Protección Económica `Pool A / B / C` y Tolerancia Dinámica (`BUG-FO-002`):**
   - `Pool A`: incorporación y despliegue JIT de Smart Accounts.
   - `Pool B`: operaciones ordinarias y transferencias `USDC` con voucher verificado.
   - `Pool C`: reserva contable bloqueada antes del fondeo (*Never-Strand-Funded-Escrow*) para garantizar gas de liberación o arbitraje de todo acuerdo financiado, calibrada al piso `CAP-0062` de Protocolo 30.
5. **Cero PII On-Chain y en Certificados Exportables:** On-chain solo viajan identificadores opacos `TRAMA-...`, direcciones `G.../C...`, montos en stroops y compromisos compactos `s256:<base64url>` (48 bytes). El **Comprobante Digital (`PDF / JSON`)** reutiliza los recibos verificados excluyendo nombres personales, URLs privadas, PINs y notas internas.
