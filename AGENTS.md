# AGENTS.md — Guía para Agentes e Ingeniería en TRAMA

Este documento establece el contexto técnico, reglas innegociables, herramientas del ecosistema Stellar y convenciones de trabajo para cualquier agente de IA o desarrollador humano que contribuya en `trama-stellar`.

---

## 1. Principios de construcción

1. **Construcción limpia desde cero:** TRAMA sobre Stellar es un producto independiente. No copiar código legado del prototipo anterior en Avalanche ni acoplar el dominio a una plataforma externa.
2. **Reutilizar antes de reinventar:** No escribir contratos inteligentes propios en Rust/Soroban cuando una primitiva auditada del ecosistema Stellar (como **Trustless Work** o **SAC SEP-41**) resuelve el caso de uso.
3. **Arquitectura modular (Puertos y Adaptadores):** Todo proveedor externo (Trustless Work, wallets, RPC, almacenamiento de evidencias, cotización FX, rampas fiat) se consume detrás de una interfaz en `src/core/ports/`.
4. **Experiencia libre de jerga cripto:** La interfaz de usuario mobile-first debe hablar en términos de acuerdos, hitos, custodia, comprobantes y dólares digitales; nunca exponer XDR, trustlines, stroops, seed phrases o gas XLM al usuario estándar.

---

## 2. Reglas críticas de seguridad y datos

- **Prohibición absoluta de PII y binarios on-chain:** Nunca enviar nombres, RUT/DNI, correos, fotos, PDFs ni URLs de buckets a Soroban, memos de Stellar o metadatos públicos de Trustless Work. On-chain solo viajan direcciones, montos, estados e identificadores opacos o compromisos `SHA-256(canonical_manifest || salt_256b)`.
- **Protección de secretos:** La API key de Trustless Work, credenciales de almacenamiento S3/R2 y llaves de patrocinio (`G_SPONSOR`) viven exclusivamente en backend. Jamás exponer secretos con prefijos públicos (`NEXT_PUBLIC_*`).
- **Persistencia obligatoria de recibos on-chain:** Los nodos estándar de **Stellar RPC** retienen `getTransaction` y `getEvents` por ~7 días. Cada transacción confirmada debe persistirse de inmediato en PostgreSQL (`chain_audit_events` con `tx_hash`, `ledger`, XDR y eventos decodificados).
- **Guardarraíl de `op_no_trust` y Firewall XDR:** Antes de fondear o liberar `USDC` hacia cualquier cuenta clásica `G...`, verificar que posea trustline activa al emisor oficial de `USDC`. Todo endpoint de `FeeBumpTransaction` debe validar una lista blanca estricta de operaciones antes de firmar.
- **Separación de llaves operativas:** Nunca concentrar `platformAddress`, `releaseSigner` y `disputeResolver` en una misma llave caliente en el servidor web. `disputeResolver` debe operar bajo esquema multisig Stellar M-de-N offline.

---

## 3. Herramientas, MCPs y Skills de referencia

Al trabajar en este repositorio, prioriza fuentes oficiales verificadas:

### Stellar Raven MCP (`stellar-raven`)
Usar `search` + `execute` para consultar documentación viva (`stellarDocs`), proyectos y auditorías (`scout`), actividad del ecosistema (`lumenloop`) y las **Stellar Skills** oficiales (`skills.stellar-dev.*`):

- `skills.stellar-dev.dapp`: `@stellar/stellar-sdk` v16+ (requiere **Node.js 22+**; no instalar `@stellar/stellar-base` por separado), `@stellar/varial-sdk`, `@creit-tech/stellar-wallets-kit` (v2 en JSR) y `smart-accounts.md`.
- `skills.stellar-dev.assets`: activos clásicos, trustlines y **Stellar Asset Contract (SAC, SEP-41)**.
- `skills.stellar-dev.data`: **Stellar RPC** (`https://soroban-testnet.stellar.org`) frente a Horizon, manejo de `sendTransaction` / `pollTransaction` y límites de retención.
- `skills.stellar-dev.standards`: mapa de SEPs (`SEP-10`, `SEP-12`, `SEP-24`, `SEP-40`, `SEP-41`, `SEP-45`) y CAPs (`CAP-51` `secp256r1`).
- `skills.stellar-dev.smart-contracts`: referencia de restricciones Soroban (TTL, rentas, seguridad) cuando se inspeccionen contratos de terceros.

### Decisiones vigentes sobre librerías Stellar (ver `docs/DECISIONS.md`)
- **No usar `passkey-kit` ni `Launchtube`:** `Launchtube` está retirado/archivado y el contrato de `passkey-kit` no cuenta con auditoría independiente.
- **Cuentas en P0 (`G...`) vs Evolución Smart Accounts (`C...`):** La API REST de Trustless Work construye transacciones esperando llaves públicas `G...` como `signer`. En P0 se utilizan cuentas `G...` abstraídas (wallet embebida no-custodial + `Stellar Wallets Kit v2` + `FeeBumpTransaction`). La adopción de `smart-account-kit` (OpenZeppelin `C...` + OpenZeppelin Relayer) requiere superar primero el spike de compatibilidad documentado en `ADR-003`.
- **No integrar Gaian en P0/Chile:** Sin rieles bancarios `CLP` verificados ni auditoría pública; las rampas futuras se abstraen detrás de `RampPort` siguiendo `SEP-24`.

---

## 4. Flujo de ramas y calidad

- Ramas: `main` (estable), `develop` (integración), `feature/<descripcion>` (trabajo diario).
- Requisitos antes de hacer merge a `develop`:
  1. Tipado estricto en TypeScript (`tsc --noEmit`) sin `any` injustificados en dominio o puertos.
  2. Cobertura de pruebas unitarias (Vitest) al 100% sobre transiciones de la máquina de estados de acuerdos y cálculo de hashes de evidencia.
  3. Verificación de que ningún test o script comitee claves privadas o `.env`.
