# ARCHITECTURE.md — Arquitectura del Núcleo Funcional (Fase 02)

## 1. Diseño modular simplificado

TRAMA implementa un **Monolito Modular Hexagonal** en **Next.js (App Router) + TypeScript**, respaldado por **PostgreSQL 16 + Drizzle ORM** y **Stellar Testnet**.

En esta etapa se prioriza un núcleo funcional limpio, completo y verificable sin infraestructura prematura (sin colas externas, microservicios ni gestión propia de llaves privadas).

```mermaid
flowchart TD
    subgraph UI["Frontend Mobile-First (Next.js App Router)"]
        LAND["Landing & Propuesta de Valor"]
        NEW["Crear Acuerdo (2 Hitos USDC + Ref CLP)"]
        SHARE["Vista Compartible / Aceptación Contraparte"]
        TRACK["Panel de Seguimiento, Check-in PIN/QR, Evidencia y Comprobantes"]
    end

    subgraph App["Dominio y Casos de Uso (/src/core)"]
        DOM["Máquina de Estados del Acuerdo + Reglas de Rol e Idempotencia"]
        HASH["Sellado Verificable SHA-256 (Cero PII On-Chain)"]
    end

    subgraph Ports["Puertos (/src/core/ports)"]
        WP["WalletAuthPort (Cliente)"]
        EP["EscrowPort (Servidor)"]
        FP["FxRatePort (Servidor, Solo Lectura)"]
        RP["RampPort (Abstracción Pospuesta)"]
    end

    subgraph Infra["Adaptadores e Infraestructura (/src/adapters & /src/db)"]
        SWK["StellarWalletsKitV2Adapter (Cuentas G...)"]
        TW["HybridTrustlessWorkV2Adapter\nRuta Principal: @trustless-work/escrow-js (Core API v2 + BackOffice)\nRespaldo/Verificación: Soroban RPC (get_escrow · FeeBump · Smart Accounts C...)"]
        REF["ReflectorSep40Adapter (USD/CLP Read-Only)"]
        DB[("PostgreSQL 16 + Drizzle ORM\nagreements · milestones · evidence_records · escrow_transactions")]
    end

    UI --> WP
    WP --> SWK
    UI --> App
    App --> DB
    App --> EP
    App --> FP
    App -.-> RP
    EP --> TW
    FP --> REF
```

---

## 2. Esquema de persistencia (PostgreSQL + Drizzle)

1. **`agreements`:** identificador público (`slug` compartible), título, categoría/escenario (`event_photography`), descripción operativa, dirección `G...` del contratante (`client_address`), dirección `G...` del prestador (`provider_address`, asignada al aceptar), monto total en `USDC`, estado del acuerdo, código de check-in verificable (hash/PIN de sesión), `escrow_contract_id` en Stellar Testnet y timestamps.
2. **`milestones`:** vínculo a `agreement_id`, índice (`0` o `1`), título, descripción del entregable, tipo de verificación (`checkin_pin_qr` | `deliverable_hash`), monto en `USDC`, estado (`pending`, `evidence_submitted`, `approved`, `released`) y timestamps.
3. **`evidence_records`:** vínculo a `agreement_id` y `milestone_index`, autor (`submitted_by`), tipo (`checkin` | `deliverable`), resumen/nota de entrega o URL externa off-chain, `salt`, `canonical_payload` y huella criptográfica `sha256_hash` anclada on-chain.
4. **`escrow_transactions`:** registro permanente append-only de recibos confirmados en Stellar Testnet (`tx_hash` único, `ledger`, `contract_id`, `operation_type`, `milestone_index`, `signer_address`, `amount_usdc`, `raw_result_summary`, `created_at`) para preservar trazabilidad más allá de los ~7 días de retención de Stellar RPC.

---

## 3. Flujo transaccional No-Custodial (Construir → Firmar → Verificar → Persistir)

Ninguna clave privada de usuario pasa por el servidor:

1. **Preparar XDR (`POST /api/agreements/[slug]/tx/prepare`):** el backend valida autorización de rol, estado actual (rechazando acciones duplicadas o fuera de orden) y precondiciones en red (existencia de cuenta y trustline `USDC`), construyendo la transacción Soroban sin firmar (`unsignedXdr`) contra el contrato oficial **Trustless Work Multi-Release V2**.
2. **Firmar en cliente (`WalletAuthPort`):** el usuario revisa la acción en lenguaje claro y firma el `unsignedXdr` con su billetera Stellar (`Stellar Wallets Kit v2`).
3. **Enviar y auditar (`POST /api/agreements/[slug]/tx/submit`):** el backend verifica criptográficamente que el XDR firmado corresponda a la operación esperada y esté firmado por la identidad autorizada, lo transmite a **Stellar RPC** (`soroban-testnet.stellar.org`), confirma el resultado en el ledger y actualiza atómicamente PostgreSQL (`agreements`, `milestones` y `escrow_transactions`).

---

## 4. Protecciones esenciales activas en el MVP

- **Control estricto de roles (Off-Chain + On-Chain `require_auth`):** solo el prestador asignado puede registrar check-in o evidencia (`change_milestone_status`); solo el contratante puede fondear, aprobar hitos (`approve_milestones`) y liberar fondos (`release_funds`).
- **Idempotencia y anti-doble pago:** validación de estado en PostgreSQL + restricción nativa del contrato Soroban (`MilestoneAlreadyReleased`) + restricción `UNIQUE(tx_hash)` en `escrow_transactions`.
- **Privacidad Cero-PII On-Chain:** en el contrato Soroban solo se registran el identificador opaco `TRAMA-...`, el compromiso `sha256:...` del acuerdo y los hashes `sha256:...` de cada evidencia.
