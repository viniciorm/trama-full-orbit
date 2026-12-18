# AGENTS.md — Guía para Agentes e Ingeniería en TRAMA

Este documento establece el contexto técnico, reglas innegociables, herramientas del ecosistema Stellar y convenciones de trabajo para cualquier agente de IA o desarrollador humano que contribuya en `trama-stellar`.

---

## 1. Principios de construcción

1. **Construcción limpia desde cero:** TRAMA sobre Stellar es un producto independiente. No copiar código legado ni acoplar el dominio a plataformas externas.
2. **Reutilizar antes de reinventar:** No escribir contratos inteligentes propios en Rust/Soroban cuando una primitiva oficial del ecosistema Stellar (**Trustless Work Multi-Release** o **SAC SEP-41**) resuelve el caso de uso.
3. **Arquitectura modular sin infraestructura prematura:** Mantener puertos limpios en `src/core/ports/` (`EscrowPort`, `WalletAuthPort`, `FxRatePort`, `RampPort`), posponiendo colas distribuidas, webhooks externos y arbitraje complejo hasta etapas posteriores.
4. **Experiencia libre de jerga cripto:** La interfaz mobile-first debe mostrar con claridad montos comprometidos, en custodia, liberados, responsable de aprobación y siguiente acción; nunca abrumar con XDR o detalles internos innecesarios.

---

## 2. Reglas críticas de seguridad y datos

- **Prohibición absoluta de PII y binarios on-chain:** Nunca enviar nombres, documentos de identidad, correos, fotos, PDFs ni URLs privadas a Soroban. On-chain solo viajan direcciones, montos, estados e identificadores opacos o compromisos `SHA-256`.
- **No construir gestión casera de claves privadas:** Las firmas de usuarios se realizan siempre del lado del cliente a través de `WalletAuthPort` (`@creit-tech/stellar-wallets-kit` v2). El servidor jamás solicita, almacena ni recibe claves secretas `S...` de contratantes o prestadores.
- **Protección de secretos de entorno:** Credenciales de base de datos, `TRUSTLESS_WORK_API_KEY` (clave de servidor para `@trustless-work/escrow-js`) y cualquier llave administrativa o de patrocinio de Testnet viven únicamente en variables de entorno de servidor (`.env`, excluido de Git) y jamás con prefijo `NEXT_PUBLIC_*`, ni impresas en logs, código o commits.
- **Persistencia obligatoria de recibos on-chain:** Stellar RPC retiene `getTransaction` y `getEvents` por ~7 días. Toda transacción confirmada debe persistirse de inmediato en PostgreSQL (`escrow_transactions`) con `tx_hash`, `ledger`, `contract_id`, operación, firmante y timestamp.
- **Autorización estricta, idempotencia y protección ante lag del indexador:** Validar en backend y on-chain (`require_auth`) que solo el rol autorizado ejecute cada transición, bloquear aprobaciones o liberaciones duplicadas sobre un mismo hito, tratar `STELLAR_TX_SUBMITTED_INDEXER_LAGGING` como confirmación exitosa sin reintentar y jamás disparar automáticamente una segunda operación en Soroban RPC ante fallos de red sin consultar antes el estado de la primera transacción en la cadena.
- **Comisiones fieles al protocolo oficial:** El `0.3%` (`30 bps`) del protocolo Trustless Work se envía exclusivamente a la cuenta oficial de Trustless Work (inyectada automáticamente por `@trustless-work/escrow-js` en V2 o hardcodeada en Mainnet; jamás usar cuentas aleatorias como fallback). La comisión de plataforma TRAMA (`TRAMA_PLATFORM_FEE_PERCENT`) es un parámetro configurable de prueba (ej. `1` = `100 bps`, o `0`) y no una tarifa comercial fija, validando siempre la conversión exacta entre porcentaje entero (`0..99`) para Core API v2 y basis points (`0..9900`) on-chain.

---

## 3. Herramientas y Hallazgos Verificados en Stellar Testnet

- **Runtime requerido:** **Node.js 22+** (`@stellar/stellar-sdk` v17+ unifica `stellar-base` y usa ESM/fetch nativo).
- **Red objetivo MVP:** **Stellar Testnet** (`https://soroban-testnet.stellar.org`, passphrase `Test SDF Network ; September 2015`).
- **USDC Testnet:**
  - Emisor clásico (trustlines `G...`): `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
  - Contrato SAC (`SEP-41`): `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
- **Trustless Work Multi-Release V2 (Testnet):**
  - `WASM hash` oficial indexado en Testnet: `3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c`
  - API REST V2 Beta opcional (`x-api-key`): `https://beta.api.trustlesswork.com`
- **Smart Accounts (`C...`) vs. Wallets (`G...`):**
  - Se comprobó empíricamente en Stellar Testnet que el contrato Soroban de Trustless Work V2 **sí acepta Smart Accounts `C...`** (`smart-account-kit` v0.8.0) como rol y receptor en invocación directa, mientras que la API REST V2 exige cuentas clásicas `G...`. Por seguridad (`smart-account-kit` aún sin auditoría independiente) y simplicidad, el MVP usa `Stellar Wallets Kit v2` (`G...`) conservando `WalletAuthPort`.
- **Reflector (`SEP-40`):** lectura de solo referencia `USD/CLP` contra el contrato FX Pulse `CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC` (jamás modifica montos pactados).

---

## 4. Flujo de ramas y calidad

- Ramas: `main` (estable), `develop` (integración), `feature/<descripcion>` (implementación incremental con commits pequeños y verificables).
- Verificaciones obligatorias antes de integrar a `develop`:
  1. `pnpm typecheck` (`tsc --noEmit`) sin errores.
  2. `pnpm test` (Vitest) en verde.
  3. Verificación de ausencia de secretos, `.env` o claves privadas en `git status` / `git diff`.
