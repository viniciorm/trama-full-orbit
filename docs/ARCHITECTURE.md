# ARCHITECTURE.md — Arquitectura Modular y Diseño Técnico

## 1. Visión arquitectónica

TRAMA se diseña como un **Monolito Modular con Arquitectura Hexagonal (Puertos y Adaptadores)** sobre TypeScript y Node.js 22 LTS.

Esta decisión evita la complejidad operativa de microservicios prematuros en el MVP, mientras aísla por completo el dominio de negocio respecto de proveedores externos (Trustless Work, wallets, oráculos, rampas fiat y almacenamiento), permitiendo exponer los mismos casos de uso tanto a la interfaz web mobile-first como a futuras integraciones B2B (ej. **CulturaGO**).

```mermaid
flowchart TD
    subgraph Clients["Canales de Entrada"]
        PWA["PWA Mobile-First (Next.js App Router)"]
        EXT["Integraciones Futuras P1 (API REST / Webhooks CulturaGO)"]
    end

    subgraph Core["Núcleo de Aplicación y Dominio (TypeScript)"]
        AG["Módulo Acuerdos & Smart Briefs"]
        EV["Módulo Evidencias & Check-in"]
        ES["Módulo Orquestación Custodia & Disputas"]
        AU["Módulo Auditoría & Perfil Verificado"]
    end

    subgraph Ports["Puertos del Dominio (/src/core/ports)"]
        WP["WalletAuthPort"]
        EP["EscrowPort"]
        SP["EvidenceStoragePort"]
        FP["FxRatePort (P1)"]
        RP["RampPort (P1)"]
    end

    subgraph Adapters["Adaptadores e Infraestructura"]
        WKA["Embedded G... Signer + Stellar Wallets Kit v2 + FeeBump Sponsor"]
        TWA["Trustless Work REST Adapter + Stellar RPC Verifier"]
        S3A["S3 / Cloudflare R2 Privado (Pre-signed URLs + SHA-256)"]
        RFA["Reflector SEP-40 Read Adapter"]
        S24["Anchor SEP-24 Adapter (Testnet Mock en P0)"]
        PG[("PostgreSQL 16 + Drizzle ORM + pg-boss")]
    end

    PWA --> Core
    EXT -.-> Core
    Core --> PG
    Core --> Ports
    WP --> WKA
    EP --> TWA
    SP --> S3A
    FP -.-> RFA
    RP -.-> S24
```

---

## 2. Stack tecnológico recomendado

| Capa | Tecnología | Justificación |
| :--- | :--- | :--- |
| **Runtime** | **Node.js 22+ LTS** + TypeScript (`strict`) | Requisito mínimo oficial de `@stellar/stellar-sdk` v16+ (ESM nativo y `fetch` integrado). |
| **Frontend + BFF** | **Next.js (App Router) PWA Mobile-First** | Acceso instantáneo vía enlace de WhatsApp sin fricción de tienda de aplicaciones, soporte de cámara móvil y compresión local de imágenes. |
| **SDK Blockchain** | `@stellar/stellar-sdk` v16+ | Simulación/envío contra Stellar RPC (`https://soroban-testnet.stellar.org`), validación de XDR, `FeeBumpTransaction` y verificación de trustlines. |
| **Custodia / Escrow** | `@trustless-work/escrow` + API REST TW (backend proxy) | Reutiliza contratos Soroban `multi-release` auditados por Runtime Verification sin mantener contratos Rust propios. |
| **Wallets (P0)** | Signer `G...` embebido no-custodial + `@creit-tech/stellar-wallets-kit` v2 (JSR) | Compatibilidad nativa con XDRs `G...` de Trustless Work, ocultando XLM mediante patrocinio de comisiones. |
| **Persistencia y Colas** | **PostgreSQL 16** + **Drizzle ORM** + **`pg-boss`** | Transacciones ACID para cambios de estado (`SELECT ... FOR UPDATE`), ledger de auditoría append-only y jobs asíncronos (TTL/SLA) sin requerir Redis adicional. |
| **Evidencias** | **Cloudflare R2 / S3 compatible privado** (MinIO en local) | Buckets privados con URLs pre-firmadas de corta duración y cálculo determinista de `SHA-256`. |
| **Testing** | **Vitest** + **Testcontainers** + **Playwright** | Pruebas unitarias de máquina de estados, pruebas de integración reales contra Postgres y flujos E2E móviles en Stellar Testnet. |

---

## 3. Módulos del dominio

1. **`identity-wallets`:** registro ligero, vinculación de dirección Stellar `G...`, autenticación criptográfica (desafío firmado / `SEP-10`), verificación/activación guiada de trustline `USDC` y servicio patrocinador de comisiones (`FeeBump`).
2. **`agreements`:** plantillas de servicio (*Smart Briefs*), máquina de estados del acuerdo, generación de enlaces compartibles con vista previa pública sin PII sensible, vencimientos de fondeo (`funding_deadline_at`) y políticas de cancelación.
3. **`escrow-settlement`:** coordinación con `EscrowPort` (despliegue `multi-release`, fondeo, cambio de estado de hito, aprobación, liberación y disputa), firewall de inspección XDR y confirmación directa contra Stellar RPC.
4. **`evidence-verification`:** check-in presencial con QR/PIN firmado temporalmente, carga privada de archivos o enlaces verificables, cálculo de manifiesto canónico con sal criptográfica (`SHA-256(canonical_json || salt_256b)`) y temporizadores SLA de revisión.
5. **`audit-reputation`:** tabla append-only `chain_audit_events`, verificador criptográfico de integridad para las partes y consolidación de métricas de cumplimiento verificado.

---

## 4. Separación estricta On-Chain vs. Off-Chain

Dos restricciones determinan el diseño de datos:
1. **Privacidad legal y de negocio:** ningún dato personal (PII) ni archivo sensible puede escribirse en una red pública inmutable.
2. **Ventana de retención de Stellar RPC:** los nodos estándar de Stellar RPC solo conservan `getTransaction` y `getEvents` durante ~7 días, mientras que un contrato de servicios para eventos puede abarcar semanas o meses.

| Dimensión | On-Chain (Stellar / Soroban / Trustless Work) | Off-Chain Operativo (PostgreSQL) | Off-Chain Binario (Bucket S3/R2 Privado) |
| :--- | :--- | :--- | :--- |
| **Contenido permitido** | `contractId` del escrow, llaves `G...` por rol, contrato SAC `USDC`, montos por hito, flags de aprobación/liberación y referencia opaca (`engagementId` UUID + hash `SHA-256` del acuerdo/evidencia). | Perfiles de usuario, términos legibles del acuerdo, estados detallados, `salt` del manifiesto de evidencia, y espejo completo `chain_audit_events` (`tx_hash`, `ledger`, `xdr_result`, eventos decodificados, timestamps). | Fotografías comprimidas de ejecución, actas PDF, respaldos tributarios (ej. PDF Boleta SII). |
| **Contenido prohibido** | Nombres, emails, teléfonos, RUT/DNI, fotos de personas/eventos, PDFs, textos libres con PII o URLs de almacenamiento. | Claves privadas de usuarios o binarios pesados en columnas de BD. | Acceso público anónimo o subida a IPFS público sin cifrar. |
| **Verificabilidad** | Estado actual vía `getLedgerEntries` e historial vía hash en exploradores / Horizon / data lakes. | Recálculo determinista del `SHA-256` contra los artefactos autorizados y cruce exacto con `tx_hash`. | Integridad por `SHA-256` validado al cierre de carga; descarga mediante Pre-signed URL (5–15 min) autenticada por rol. |

---

## 5. Controles de seguridad y confiabilidad

1. **Proxy Backend para Trustless Work:** el cliente nunca recibe la API key de Trustless Work. El backend solicita el `unsignedXdr`, **verifica criptográficamente el XDR** (contrato destino, función invocada, montos y destinatarios) antes de entregarlo al usuario para su firma.
2. **Firewall de Patrocinio (`FeeBumpTransaction`):** la cuenta patrocinadora `G_SPONSOR` solo envuelve transacciones autenticadas, sujetas a *rate limiting* por usuario/acuerdo y restringidas exclusivamente a:
   - `ChangeTrust` hacia el emisor oficial de `USDC` en la red configurada.
   - Invocaciones Soroban autorizadas hacia contratos de escrow registrados por el acuerdo en TRAMA.
3. **Aislamiento de llaves de gobernanza:**
   - `approver` y `releaseSigner` (flujo estándar): cuenta `G...` del contratante (100% no-custodial).
   - `platformAddress`: cuenta `G...` fría/separada únicamente receptora de comisión con trustline `USDC` pre-configurada.
   - `disputeResolver`: cuenta `G...` **Multisig M-de-N (2-de-3)** fuera del servidor de aplicaciones, utilizada exclusivamente ante disputas abiertas o escalamiento por SLA de *ghosting* vencido con evidencia sellada.
4. **Pre-chequeo anti-`op_no_trust`:** ninguna operación de fondeo o liberación se despacha sin confirmar antes en red que `approver`, `receiver` y `platformAddress` mantienen trustline `USDC` válida y autorizada.

---

## 6. Estrategia de pruebas automatizadas

- **Unitarias (Vitest):** 100% de transiciones válidas e inválidas de la máquina de estados del acuerdo, serialización canónica y hashing `SHA-256` de evidencias, y validador/firewall de operaciones XDR.
- **Contrato de Puertos (Vitest + Testcontainers PostgreSQL):** pruebas de `EscrowPort`, `WalletAuthPort` y `EvidenceStoragePort` contra adaptadores simulados deterministas y base de datos real con bloqueo pesimista (`FOR UPDATE`).
- **Integración Testnet (Vitest opt-in / CI nocturno):** ciclo real en **Stellar Testnet** (Friendbot + trustline `USDC` Testnet + despliegue, fondeo, hito y liberación en sandbox de Trustless Work + persistencia del recibo RPC).
- **End-to-End Móvil (Playwright):** emulación de viewport móvil (iOS/Android) recorriendo creación de enlace, aceptación, fondeo, check-in QR, carga de evidencia y verificación del certificado auditable.
