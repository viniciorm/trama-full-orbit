# TRAMA

**Plataforma modular de contratación directa, verificación de cumplimiento y custodia de pagos por hitos sobre Stellar.**

TRAMA permite que personas y organizaciones formalicen acuerdos de servicio, compartan condiciones claras mediante un enlace único, custodien fondos de forma no-custodial en dólares digitales (`USDC`), registren evidencias verificables en terreno (QR/PIN y huella criptográfica `SHA-256`) y liberen pagos por hitos sobre **Stellar Testnet** con trazabilidad auditable completa y cero datos personales en blockchain.

El escenario principal implementado en este núcleo funcional es la **contratación de un fotógrafo para cubrir un evento** con dos hitos diferenciados de cumplimiento y pago.

---

## Funcionalidades implementadas (Núcleo Funcional MVP)

1. **Creación de acuerdos con 2 hitos en `USDC`:** formulario mobile-first (*Smart Brief*) con equivalencia referencial `CLP` en tiempo real consultada en solo lectura desde **Reflector (`SEP-40`)**.
2. **Enlace compartible y aceptación desde sesión independiente:** bloqueo contra auto-contratación y conexión de billeteras no-custodiales mediante **`Stellar Wallets Kit v2`** (`WalletAuthPort`).
3. **Custodia real híbrida con Trustless Work Multi-Release V2 (`@trustless-work/escrow-js` + Soroban RPC en Stellar Testnet):**
   - **Ruta principal mediante SDK oficial `@trustless-work/escrow-js`:** despliegue Factory en 1 transacción atribuida a TRAMA en BackOffice (`X-TW-Platform: trama`), fondeo en `USDC`, actualización de estado/evidencia, aprobación + liberación combinada en **1 sola firma** (`approveAndReleaseMilestones`) o en 2 pasos separados, destinatario oficial del `0.3%` de comisión del protocolo Trustless Work (sin cuentas aleatorias) y comisión de plataforma configurable como parámetro de prueba (`TRAMA_PLATFORM_FEE_PERCENT`).
   - **Verificación independiente y resiliencia en Soroban RPC:** lectura directa de contrato (`get_escrow` + balance SAC `USDC`), protección anti-duplicados ante lag del indexador (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING`), patrocinio opcional `FeeBumpTransaction` y compatibilidad conservada para futuras Smart Accounts (`C...`).
4. **Verificación de cumplimiento sin PII on-chain:**
   - **Hito 1:** Check-in presencial validado mediante código **PIN de 6 dígitos o token QR** exclusivo del evento.
   - **Hito 2:** Registro de entrega final con compromiso criptográfico determinista `SHA-256(canonical_payload || salt)`.
5. **Trazabilidad, Trustless Work Viewer y comprobantes persistentes:** almacenamiento inmediato en PostgreSQL (`escrow_transactions` y `evidence_records`) para superar la ventana de retención de ~7 días de Stellar RPC, junto con auditoría directa en **Trustless Work Escrow Viewer** (`viewer.trustlesswork.com/testnet/v2/<contractId>`), Stellar Expert y consulta en vivo contra `soroban-testnet.stellar.org`.

---

## Requisitos previos

- **Node.js 22.12+** y **pnpm 10+**
- **Docker** (para PostgreSQL 16 local)

---

## Ejecución local reproducible

```bash
# 1. Configurar variables de entorno locales (sin secretos comprometidos en Git)
cp .env.example .env

# 2. Iniciar PostgreSQL 16 local (puerto 5434)
docker compose up -d

# 3. Instalar dependencias
pnpm install

# 4. Aplicar esquema Drizzle en PostgreSQL
pnpm db:push

# 5. Iniciar servidor de desarrollo (http://localhost:3000)
pnpm dev
```

---

## Pruebas automatizadas y verificación en Stellar Testnet

```bash
# Verificación estricta de tipos TypeScript
pnpm typecheck

# Suite unitaria e integración local (máquina de estados, autorización, anti-duplicados y hashes SHA-256)
pnpm test

# Verificación end-to-end real en Stellar Testnet + PostgreSQL (ciclo completo de 2 sesiones y 2 hitos con USDC real de prueba)
pnpm verify:testnet
```

---

## Documentación técnica

- [AGENTS.md](./AGENTS.md) — Reglas de ingeniería, seguridad y convenciones del proyecto.
- [docs/PRODUCT.md](./docs/PRODUCT.md) — Visión de producto, flujo operativo y priorización.
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Arquitectura modular hexagonal, persistencia y seguridad XDR.
- [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) — Validaciones empíricas en Testnet (Trustless Work V2, Smart Accounts `C...`, `FeeBump`, Reflector y Gaian).
- [docs/DECISIONS.md](./docs/DECISIONS.md) — ADRs actualizados y estado de incertidumbres técnicas.
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Evolución por etapas (MVP actual y funcionalidades pospuestas P1/P2).
- [docs/research/PARTY-MODE.md](./docs/research/PARTY-MODE.md) — Evaluación crítica multidisciplinaria inicial.
