# TRAMA

**Plataforma independiente de contratación directa, verificación de cumplimiento y pagos protegidos por hitos sobre Stellar.**

TRAMA permite que personas y organizaciones que contratan o prestan servicios profesionales formalicen acuerdos claros en segundos, los compartan mediante un enlace único, resguarden el presupuesto en custodia programable (`USDC`) con equivalencia referencial en pesos chilenos (`CLP`), validen hitos presenciales y entregas digitales sin exponer datos personales en blockchain, y liberen cada pago en **una sola firma** con comprobantes auditables.

- **Aplicación pública (Stellar Testnet):** https://trama-stellar.vercel.app
- **Dossier de evidencias, contratos y transacciones Testnet:** [docs/evidence/README.md](./docs/evidence/README.md)

---

## Dos experiencias públicas de demostración

### Experiencia A — Recorrido sin necesidad de conectar wallet (Solo lectura)
Permite a cualquier visitante explorar acuerdos reales ejecutados en **Stellar Testnet** mediante el SDK oficial `@trustless-work/escrow-js`, protegidos contra modificaciones desde sesiones anónimas:
1. **Fondos activos en custodia (`0.65 USDC`):** `/acuerdos/feria-diseno-barrio-italia-1a0314` — Hito 1 validado con PIN presencial y liberado en 1 firma (`0.35 USDC`), Hito 2 con evidencia `SHA-256` registrada ([Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB)).
2. **Acuerdo 100% completado y liquidado (`1.00 USDC`):** `/acuerdos/encuentro-escenico-gam-a1f8de` — Ciclo completo de 2 hitos con 7 transacciones reales auditables ([Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ)).

### Experiencia B — Flujo interactivo con tu propia wallet en Stellar Testnet
1. Conecta una billetera compatible mediante **Stellar Wallets Kit v2** (Freighter, Albedo, xBull, LOBSTR, Rabet o Hana configurada en red **Testnet**).
2. Usa el asistente integrado en 1 clic para activar la cuenta y obtener **`+5.00 USDC` de prueba gratuitos**.
3. Crea un acuerdo en `/nuevo`, abre el enlace compartible desde una segunda sesión independiente para aceptar como prestador, fondea la custodia, valida el Check-in presencial (PIN/QR), sella la entrega `SHA-256` y aprueba+libera el pago en una sola firma.

---

## Arquitectura híbrida y componentes principales

- **Custodia oficial Trustless Work Multi-Release V2 (`EscrowPort` híbrido):**
  - **Ruta principal (`@trustless-work/escrow-js`):** despliegue Factory atribuido a TRAMA en BackOffice (`X-TW-Platform: trama`), fondeo, actualización de hitos, aprobación + liberación en **1 firma** (`approveAndReleaseMilestones`) y destinatario oficial del `0.3%` del protocolo Trustless Work (jamás cuentas aleatorias). El parámetro de plataforma `TRAMA_PLATFORM_FEE_PERCENT` es configurable en entorno de prueba y no constituye una tarifa comercial definitiva.
  - **Verificación independiente en Soroban RPC (`soroban-testnet.stellar.org`):** lectura directa del contrato y balance SAC `USDC`, firewall criptográfico de XDR firmado, protección contra transacciones duplicadas ante lag del indexador (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING`), patrocinio opcional `FeeBumpTransaction` y compatibilidad preparada para futuras Smart Accounts `C...`.
- **Equivalencia referencial `USD/CLP` (`FxRatePort`):** lectura en vivo de solo referencia desde **Reflector (`SEP-40`)** (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`), sin modificar montos pactados.
- **Privacidad y seguridad:** cero PII ni archivos sensibles en blockchain (solo compromisos `SHA-256` con sal), PIN/QR de recinto cifrados en reposo con `AES-256-GCM`, autorización por rol y persistencia inmediata de recibos en PostgreSQL (`escrow_transactions`) para superar la ventana de ~7 días de Stellar RPC.

---

## Instalación y ejecución local

### Requisitos
- **Node.js 22.12+** y **pnpm 10+**
- **Docker** (PostgreSQL 16 local en puerto `5434`) o una instancia PostgreSQL compatible

### Pasos
```bash
# 1. Crear archivo local de variables de entorno (excluido de Git)
cp .env.example .env
# Configura TRUSTLESS_WORK_API_KEY en .env (solo servidor, nunca NEXT_PUBLIC_*)

# 2. Levantar PostgreSQL 16 local
docker compose up -d

# 3. Instalar dependencias y sincronizar esquema Drizzle
pnpm install
pnpm db:push

# 4. Cargar acuerdos reales de demostración (solo lectura) en PostgreSQL
pnpm db:seed-showcase

# 5. Iniciar aplicación en http://localhost:3000
pnpm dev
```

---

## Verificación de calidad y pruebas

```bash
# Verificación estricta de tipos TypeScript
pnpm typecheck

# Suite automatizada unitaria e integración PostgreSQL (Vitest)
pnpm test

# Compilación productiva Next.js
pnpm build

# Flujo E2E real con 2 sesiones en Stellar Testnet vía @trustless-work/escrow-js + BackOffice
pnpm verify:sdk-testnet

# Auditoría E2E de 2 sesiones independientes, seguridad y límites de tasa contra la URL pública
pnpm verify:public-url
```

---

## Limitaciones de la versión Testnet (`v0.2.0-testnet`)

- Opera exclusivamente sobre **Stellar Testnet** con activos `USDC` de prueba sin valor comercial.
- El parámetro `TRAMA_PLATFORM_FEE_PERCENT` (`1%` por defecto, admite `0%`) es estrictamente un valor técnico configurable de prueba.
- Rampas fiduciarias locales (`RampPort`), Smart Accounts con passkeys (`C...`), arbitraje multisig y marketplace abierto están desacoplados para etapas posteriores del roadmap.

---

## Documentación del repositorio

- [AGENTS.md](./AGENTS.md) — Reglas innegociables de ingeniería, seguridad y convenciones.
- [docs/evidence/README.md](./docs/evidence/README.md) — Capturas, contratos, hashes completos, BackOffice `scope: mine` y pruebas.
- [docs/PRODUCT.md](./docs/PRODUCT.md) — Propuesta de valor, flujo operativo y priorización.
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Arquitectura hexagonal, modelo de datos y seguridad XDR.
- [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) — Integraciones verificadas en Stellar Testnet.
- [docs/DECISIONS.md](./docs/DECISIONS.md) — Registro de decisiones arquitectónicas (`ADR-001` a `ADR-007`).
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Hoja de ruta evolutiva del producto.
