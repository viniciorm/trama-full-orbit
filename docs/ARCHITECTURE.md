# ARCHITECTURE.md — Arquitectura del Núcleo Funcional (`v0.2.0-testnet`)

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

1. **`agreements`:** identificador público (`slug` compartible), `engagement_id`, título, categoría/escenario (`event_photography`), descripción operativa, dirección `G...` del contratante (`client_address`), dirección `G...` del prestador (`provider_address`, asignada al aceptar), monto total en `USDC`, `platform_fee_bps` referencial de prueba, estado del acuerdo, credenciales de check-in protegidas (`checkin_pin_hash`, `checkin_pin_encrypted` con `AES-256-GCM`, `organizer_token_hash` y contador anti-fuerza bruta), bandera `is_demo` (inmutabilidad de demostraciones públicas), `escrow_contract_id`, modo de integración (`trustless-work-sdk-v2` | `soroban-rpc-direct`) y timestamps.
2. **`milestones`:** vínculo a `agreement_id`, índice (`0` o `1`), título, descripción del entregable, tipo de verificación (`checkin_pin_qr` | `deliverable_evidence`), monto en `USDC`, estado (`pending`, `evidence_submitted`, `approved`, `released`), hash `SHA-256` de evidencia anclado y timestamps.
3. **`evidence_records`:** vínculo a `agreement_id` y `milestone_index`, autor (`submitted_by_address`), método de verificación (`checkin_pin` | `checkin_qr` | `photo_delivery_sha256`), resumen/nota de entrega o URL externa off-chain, `salt`, `canonical_payload`, huella criptográfica `sha256_commitment` anclada on-chain y `on_chain_tx_hash`.
4. **`escrow_transactions`:** registro permanente append-only de recibos confirmados en Stellar Testnet (`tx_hash` único, `ledger`, `contract_id`, `operation_type`, `milestone_index`, `signer_address`, `amount_usdc`, `route_used`, `raw_result_summary`, `created_at`) para preservar trazabilidad más allá de los ~7 días de retención de Stellar RPC.

---

## 3. Flujo transaccional No-Custodial (Construir → Firmar → Verificar → Persistir)

Ninguna clave privada de usuario pasa por el servidor:

1. **Preparar XDR (`POST /api/agreements/[slug]/tx/prepare`):** el backend valida autorización de rol, bandera `isDemo` (bloqueando escrituras sobre acuerdos de demostración), estado actual (rechazando acciones duplicadas o fuera de orden) y precondiciones on-chain (`Soroban RPC`), construyendo la transacción sin firmar (`unsignedXdr`) mediante la ruta principal **`@trustless-work/escrow-js`** (`X-TW-Platform: trama`) contra el contrato oficial **Trustless Work Multi-Release V2 (Beta en Stellar Testnet)**.
2. **Firmar en cliente (`WalletAuthPort`):** el usuario revisa la acción en lenguaje claro (incluyendo la operación combinada de **aprobar y liberar en 1 sola firma**) y firma el `unsignedXdr` con su billetera Stellar (`Stellar Wallets Kit v2`).
3. **Validar, enviar y auditar (`POST /api/agreements/[slug]/tx/submit`):** el **XDR Firewall** del backend verifica criptográficamente red (`Test SDF Network ; September 2015`), firma `Ed25519`, contrato destino y función Soroban exacta antes de transmitir vía `@trustless-work/escrow-js` (`sendTransaction`). Ante lag del indexador (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING`) o corte HTTP, verifica `getTransaction(txHash)` en **Soroban RPC** (`soroban-testnet.stellar.org`) en modo solo lectura sin reenviar ni duplicar operaciones, y persiste atómicamente el recibo en PostgreSQL (`agreements`, `milestones` y `escrow_transactions`).

---

## 4. Protecciones esenciales activas (`v0.2.0-testnet`)

- **Control estricto de roles (Off-Chain + On-Chain `require_auth`):** solo el prestador asignado puede registrar check-in o evidencia (`change_milestone_status`); solo el contratante puede fondear, aprobar hitos, liberar fondos o ejecutar `approve_and_release_milestone` en 1 firma.
- **XDR Firewall, límites de tasa y protección de PIN:** validación estricta de operación Soroban firmada, cifrado `AES-256-GCM` de credenciales PIN/QR en reposo (reveladas solo al organizador autenticado con token o desafío firmado), bloqueo tras 5 intentos fallidos de PIN, límites de ventana deslizante (`HTTP 429` + `Retry-After`) e inmutabilidad estricta de acuerdos públicos de demostración (`isDemo = true`).
- **Idempotencia y anti-doble pago:** validación de estado en PostgreSQL + verificación en Soroban RPC ante lag del indexador + restricción nativa del contrato Soroban + restricción `UNIQUE(tx_hash)` en `escrow_transactions`.
- **Privacidad Cero-PII On-Chain:** en el contrato Soroban solo se registran el identificador opaco `TRAMA-...`, el compromiso `sha256:...` del acuerdo y los hashes `sha256:...` de cada evidencia.
