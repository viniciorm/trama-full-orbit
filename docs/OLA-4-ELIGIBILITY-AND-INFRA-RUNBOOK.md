# TRAMA Full Orbit — Ola 4: Elegibilidad, Infraestructura Independiente, Reconciliación Financiera y Seguridad

Este documento consolida el marco de procedencia transparente, el diseño de infraestructura aislada, la reconciliación financiera forense y los controles de seguridad de **TRAMA Full Orbit (`v0.3.0-full-orbit`)**.

> **Declaración transparente de procedencia y elegibilidad:**
> TRAMA es un desarrollo propio bajo licencia MIT (`Copyright (c) 2026 Marcos Vinicio Reyes`). `TRAMA Full Orbit` constituye una evolución arquitectónica y funcional sustancial respecto del MVP regional congelado en `viniciorm/trama-stellar` (`v0.2.0-testnet`, commit `2fd3b0c36858a22abc80e44d21d60acb4938aeec`). Mantenemos una declaración pública, verificable y transparente del baseline previo y del delta desarrollado específicamente durante *Stellar Hacks: Full Orbit*, sin afirmar que los organizadores hayan emitido una confirmación expresa de elegibilidad cruzada, y preservando `viniciorm/trama-stellar` **100% intacto**.

---

## 1. Instrucciones Concretas para Verificar Elegibilidad desde Sesiones Autenticadas (Sección 3)

La separación técnica (`viniciorm/trama-full-orbit` independiente de `viniciorm/trama-stellar`) protege el entregable congelado de Stellar Chile, pero **no sustituye la verificación jurídica/reglamentaria de ambas bases**. Dado que ciertos apartados de DoraHacks/organizadores requieren sesión autenticada del participante o canales privados (Discord/Telegram/correo de confirmación), ejecuta los siguientes 3 pasos desde tu sesión autenticada antes de autorizar la **Ola 4B**:

### Paso 1 — Verificar Bases Oficiales de *Stellar Hacks: Full Orbit* (DoraHacks)
1. Abre desde tu navegador autenticado en DoraHacks:
   - https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail
   - Pestañas **"Overview / Rules"**, **"Submission Guidelines"** y el formulario **"Submit BUIDL"**.
2. Revisa específicamente las cláusulas sobre:
   - **Pre-existing Code / Own Project Evolution:** Confirmar que se permite postular una evolución sustancial de un proyecto propio previo siempre que:
     - Se declare explícitamente el **baseline previo** (`viniciorm/trama-stellar`, tag `v0.2.0-testnet`, commit `2fd3b0c36858a22abc80e44d21d60acb4938aeec`).
     - Se documente con trazabilidad Git verificable qué se construyó **durante el período elegible de Full Orbit** (Passkeys WebAuthn, OpenZeppelin Smart Accounts `C...`, Relayer `0 XLM`, Lazy Deploy, TW Factory V2 `1-tx`, `Pool A/B/C`, Demo Guiada dual-rol, 6 Smart Brief Templates, i18n `ES/EN`, 8 divisas Reflector, `KoyweRampAdapter` y mitigaciones `SEC-01..SEC-05`).
   - **Multi-Hackathon Submissions:** Verificar si existe alguna restricción sobre proyectos que hayan participado previamente en una hackatón regional del ecosistema Stellar (*Build Your Bridge — Stellar Chile*) y si los jueces evalúan exclusivamente el **delta construido durante Full Orbit**.
   - **Submission Deadline & Public Repo Requirement:** Confirmar la fecha y hora exacta de cierre vigente en el panel de envío (extendida oficialmente en DoraHacks al **1 de enero de 2027, 14:00 UTC-3 / 17:00 UTC**) y que el repositorio público sea accesible sin login.

### Paso 2 — Verificar Bases Oficiales de *Stellar Chile — Build Your Bridge*
1. Abre la convocatoria donde realizaste el envío original de `v0.2.0-testnet` (DoraHacks / plataforma oficial de Stellar Chile + correo o Discord oficial del programa).
2. Revisa estas cuatro preguntas clave:
   - **Congelamiento del entregable evaluado:** Confirmar si las bases exigen únicamente conservar intactos el repositorio/commit/tag/URL declarados en el formulario de entrega (`viniciorm/trama-stellar` @ `2fd3b0c36858a22abc80e44d21d60acb4938aeec` y `https://trama-stellar.vercel.app/`), lo cual nuestra estrategia de repositorio independiente (`viniciorm/trama-full-orbit`) preserva al 100%.
   - **Desarrollo posterior en paralelo:** Verificar que no exista ninguna cláusula de exclusividad temporal que prohíba continuar evolucionando el producto en un repositorio separado mientras dura la deliberación del jurado de Stellar Chile.
   - **Participación en hackatones globales posteriores de SDF:** En el ecosistema Stellar Development Foundation (SDF), los hackatones regionales (*Build Your Bridge*) suelen actuar como semillero hacia hackatones globales (*Stellar Hacks*), pero conviene confirmar por escrito que no exista incompatibilidad de premios sobre el mismo código base (y que declarar el baseline `v0.2.0-testnet` evita cualquier solapamiento).
   - **Propiedad intelectual del código propio:** Confirmar que el equipo conserva el 100% de la titularidad MIT sobre su código (`Copyright (c) 2026 Marcos Vinicio Reyes`).

### Paso 3 — Consulta Rápida de Respaldo (Solo si encuentras una cláusula ambigua)
Si cualquiera de los textos anteriores presenta ambigüedad, envía este mensaje breve en el canal oficial de soporte (`#questions` / soporte de organizadores en Discord de Stellar Developers o DoraHacks) antes de publicar:

> *"Hi team! We submitted an initial MVP (`v0.2.0-testnet`, classic wallets only) to the regional Stellar Chile hackathon (`viniciorm/trama-stellar`), which remains frozen for their judging. For Stellar Hacks: Full Orbit, we built a major architectural evolution (`v0.3.0-full-orbit`: WebAuthn Passkeys, OpenZeppelin Smart Accounts `C...`, gasless sponsorship via OZ Relayer Channels, Lazy Deploy, multi-sector Smart Brief templates, guided dual-role demo, and ES/EN + 8-currency Reflector support). To avoid touching the frozen Stellar Chile submission, we plan to publish this evolution in a dedicated public repo (`viniciorm/trama-full-orbit`) preserving full Git history and explicitly declaring the `v0.2.0-testnet` baseline and the Full Orbit delta in the README and BUIDL submission. Could you confirm this matches Full Orbit's pre-existing code / baseline disclosure rules?"*

### Criterio de Desbloqueo hacia Ola 4B
Una vez que verifiques ambos puntos, indícame expresamente en el chat:
- **"Elegibilidad confirmada. Autorizo ejecutar Ola 4B y publicar `viniciorm/trama-full-orbit`."**

---

## 2. Plan de Infraestructura Independiente para Full Orbit (Sección 4)

Toda la infraestructura de Full Orbit está diseñada para operar **100% aislada** de Stellar Chile. **Nunca compartas claves secretas ni tokens por el chat**; todas las credenciales sensibles se ingresan directamente en el panel de variables de servidor de Vercel o en tu `.env` local excluido de Git.

### 2.1 Matriz de Recursos Independientes

| Componente | Entorno Stellar Chile (NO TOCAR) | Entorno Full Orbit (NUEVO / AISLADO) | Quién lo ejecuta |
| :--- | :--- | :--- | :--- |
| **Repositorio GitHub** | `viniciorm/trama-stellar` (`main` @ `2fd3b0c3...`) | `viniciorm/trama-full-orbit` (historia Git auténtica + delta Olas 0–4) | Automatizable vía GitHub MCP / `gh` tras tu autorización en Ola 4B |
| **Base de datos Neon** | Proyecto Neon original de Stellar Chile | Nuevo proyecto Neon: **`trama-full-orbit-db`** (esquema limpio vía `pnpm db:push`, **0 datos importados** de Stellar Chile) | **Intervención tuya** en consola Neon (crear proyecto y copiar `DATABASE_URL` directo a Vercel) |
| **Proyecto Vercel** | Proyecto original (`https://trama-stellar.vercel.app/`) | Nuevo proyecto Vercel: **`trama-full-orbit`** conectado exclusivamente a `viniciorm/trama-full-orbit` | **Intervención tuya** en Vercel Dashboard |
| **Dominio canónico y WebAuthn `rpId`** | `trama-stellar.vercel.app` (sin Passkeys) | Dominio: **`https://trama-full-orbit.vercel.app/`** · `NEXT_PUBLIC_WEBAUTHN_RP_ID="trama-full-orbit.vercel.app"` · `NEXT_PUBLIC_APP_URL="https://trama-full-orbit.vercel.app"` | Verificar disponibilidad al crear el proyecto Vercel antes de fijar `rpId` definitivo |
| **OpenZeppelin Relayer Channels** | No utilizado en `v0.2.0-testnet` | Cuenta/API Key dedicada Testnet (`https://channels.openzeppelin.com/testnet/gen`) configurada solo en servidor (`OZ_RELAYER_API_KEY`) | **Intervención tuya** para generar API Key y pegarla en Vercel Server Env |
| **Tesorería Testnet & `Pool A/B/C`** | Cuenta Testnet anterior | Nuevos keypairs Testnet independientes (`TRAMA_GAS_SPONSOR_SECRET_KEY`, `TRAMA_DISPUTE_RESOLVER_PUBLIC_KEY`, `TRAMA_PIN_ENCRYPTION_SECRET`, `TRAMA_DIAGNOSTICS_TOKEN`) | Generación local fuera de Git (`openssl` / script local) y carga directa en Vercel |
| **Sesiones Demo Guiada** | Acuerdos estáticos de solo lectura | Keypairs efímeros por sesión aislados en `trama-full-orbit-db` (`demo_sandbox_sessions`) con limpieza de `Pool C` al expirar/reiniciar | Automático en runtime |

### 2.2 Clasificación Exacta de Variables de Entorno (`trama-full-orbit` en Vercel)

#### Variables Públicas (`NEXT_PUBLIC_*` — idénticas a `.env.example`, sin ningún secreto)
```env
NEXT_PUBLIC_APP_URL="https://trama-full-orbit.vercel.app"
NEXT_PUBLIC_WEBAUTHN_RP_ID="trama-full-orbit.vercel.app"
NEXT_PUBLIC_WEBAUTHN_RP_NAME="TRAMA"
NEXT_PUBLIC_STELLAR_NETWORK="testnet"
NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
NEXT_PUBLIC_STELLAR_RPC_URL="https://soroban-testnet.stellar.org"
NEXT_PUBLIC_STELLAR_HORIZON_URL="https://horizon-testnet.stellar.org"
NEXT_PUBLIC_USDC_ISSUER="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
NEXT_PUBLIC_USDC_SAC="CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"
```

#### Variables Exclusivas de Servidor (JAMÁS usar prefijo `NEXT_PUBLIC_*` ni pegar en chat)
- `DATABASE_URL` → Cadena de conexión de Neon `trama-full-orbit-db` (`?sslmode=require`).
- `TRUSTLESS_WORK_API_BASE_URL="https://beta.api.trustlesswork.com"`
- `TRUSTLESS_WORK_API_KEY` → Clave de servidor para Trustless Work REST API V2 (`https://backoffice.trustlesswork.com`).
- `TRAMA_TW_PLATFORM_ID="trama"`
- `TW_MULTI_RELEASE_V2_WASM_HASH="3d9241655390f03c80536a2ef29dc350fb6c50f4d29dec380c366ab7ec24263c"`
- `TW_TESTNET_PROTOCOL_FEE_ADDRESS="GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF"`
- `TRAMA_PLATFORM_FEE_PERCENT="0"` → **`0%` comisión propia de TRAMA** (solo aplica el `0.3%` oficial del protocolo Trustless Work).
- `TRAMA_TESTNET_ADMIN_SECRET` → Cuenta `S...` exclusiva de Testnet fondeada vía Friendbot para tesorería/patrocinio FeeBump de failover y faucet USDC Testnet.
- `TRAMA_TESTNET_RESOLVER_SECRET` → Cuenta `S...` exclusiva de Testnet independiente del admin (`SEC-02`) para el rol `dispute_resolver` en pruebas de resolución Testnet.
- `TRAMA_PLATFORM_FEE_RECEIVER_ADDRESS` → Dirección pública `G...` requerida por el ABI de TW V2 (`0 USDC` recibidos cuando `TRAMA_PLATFORM_FEE_PERCENT="0"`).
- `OZ_RELAYER_BASE_URL="https://channels.openzeppelin.com/testnet"`
- `OZ_RELAYER_API_KEY` → API Key obtenida en `https://channels.openzeppelin.com/testnet/gen`.
- `REFLECTOR_MAINNET_RPC_URL="https://soroban-rpc.mainnet.stellar.gateway.fm"`
- `REFLECTOR_FX_ORACLE_CONTRACT_ID="CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC"`
- `TRAMA_PIN_ENCRYPTION_SECRET` → Secreto aleatorio de 32+ bytes (`openssl rand -hex 32`) para cifrado `AES-256-GCM` de códigos PIN/QR en reposo.
- `TRAMA_DIAGNOSTICS_TOKEN` → Token `Bearer` aleatorio (`openssl rand -hex 24`) que protege `GET /api/diagnostics/economics`.
- `TRAMA_DAILY_SPONSOR_BUDGET_XLM="40"` → Presupuesto diario dinámico configurable (`Pool A: 25%`, `Pool B: 45%`, `Pool C: 30%` protegido).

### 2.3 Inicialización Limpia de `trama-full-orbit-db`
Una vez creada la base `trama-full-orbit-db` en Neon, se inicializa únicamente su estructura de tablas sin migrar ningún registro de Stellar Chile:
```bash
DATABASE_URL="<URL_NEON_FULL_ORBIT_EN_ENV_LOCAL>" pnpm db:push
```
*(Los 3 acuerdos históricos de solo lectura de la portada cuentan con fallback estático de lectura, por lo que no requieren copiar usuarios, sesiones ni credenciales de la base anterior).*

---

## 3. Reconciliación Financiera Forense: `0.987 USDC` vs `0.997 USDC` (Sección 7)

### 3.1 Desglose Exacto en Stroops del Flujo E2E de Ola 3 (`0.9870000 USDC`)

Se auditaron directamente los eventos XDR Protocol 23+ (`tw_release` y transferencias `USDC SAC`) en Soroban RPC del contrato `CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS` (`engagement_id: TRAMA-MXZ66TN2-A832`, Fotógrafo Passkey `CBIV5IKALBLNAOAWHL3RADNVEJ2OPSJIIJ3LLUPMEKBEXCH2SII4VTKT`):

| Concepto | Hito 1 (`40%` — Check-in PIN/QR) | Hito 2 (`60%` — Entrega `SHA-256`) | Total Acuerdo | Destinatario On-Chain Verificado |
| :--- | ---: | ---: | ---: | :--- |
| **Hash de transacción (`approve_and_release`)** | `9ffc2878...e4791ab` (Ledger `#6389707`) | `e4d51480...eed6b80` (Ledger `#6389709`) | 2 liberaciones en 1 firma | Soroban Testnet |
| **Monto bruto pactado** | `0.4000000 USDC` (`4,000,000` stp) | `0.6000000 USDC` (`6,000,000` stp) | **`1.0000000 USDC`** (`10,000,000` stp) | Custodia inicial del contrato TW V2 |
| **Comisión oficial Trustless Work (`0.30%` / `30 bps`)** | `-0.0012000 USDC` (`12,000` stp) | `-0.0018000 USDC` (`18,000` stp) | **`-0.0030000 USDC`** (`30,000` stp) | `GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF` (Wallet oficial TW V2) |
| **Parámetro heredado de prueba `platform_fee` (`1.00%` / `100 bps`)** | `-0.0040000 USDC` (`40,000` stp) | `-0.0060000 USDC` (`60,000` stp) | **`-0.0100000 USDC`** (`100,000` stp) | `GD2GLADDPBEJOA2PDUML75XWLJAWR3Q76Z4SUQJUQQPAID6HP6YSBX7X` (Plataforma Testnet) |
| **Pérdida por redondeo** | `0.0000000 USDC` (`0` stp) | `0.0000000 USDC` (`0` stp) | **`0.0000000 USDC`** (`0` stp) | División entera exacta en stroops |
| **Monto neto recibido por el fotógrafo** | `0.3948000 USDC` (`3,948,000` stp) | `0.5922000 USDC` (`5,922,000` stp) | **`0.9870000 USDC`** (`9,870,000` stp) | `CBIV5IKALBLNAOAWHL3RADNVEJ2OPSJIIJ3LLUPMEKBEXCH2SII4VTKT` |
| **Saldo final remanente en el escrow** | `0.6000000 USDC` tras Hito 1 | **`0.0000000 USDC`** tras Hito 2 | **`0.0000000 USDC`** (`0` stp) | Liquidación total verificada vía `USDC_SAC.balance` |

### 3.2 Causa Identificada y Corrección Aplicada en Ola 4A (`0%` Comisión TRAMA)

1. **Causa raíz:** El archivo `src/core/domain/fees.ts` conservaba desde `v0.2.0-testnet` la constante `DEFAULT_TEST_PLATFORM_FEE_PERCENT = 1` (`100 bps`). Cuando `TRAMA_PLATFORM_FEE_PERCENT` no estaba definida explícitamente en `"0"`, los nuevos acuerdos inicializaban `platform_fee = 100` (`1.00%`) además del `0.30%` oficial de Trustless Work (`1.30%` total → `0.987 USDC`), mientras algunos textos de creación mencionaban únicamente el `0.3%` del protocolo.
2. **Corrección aplicada en Ola 4A (cumpliendo Sección 7: no introducir comisión propia de TRAMA):**
   - `DEFAULT_TEST_PLATFORM_FEE_PERCENT` actualizado a **`0` (`0 bps`)** en `src/core/domain/fees.ts`, `.env.example` (`TRAMA_PLATFORM_FEE_PERCENT="0"`) y `src/db/schema.ts`.
   - En un acuerdo de **`1.0000000 USDC`** bajo la configuración por defecto (`0%` TRAMA):
     - Comisión oficial Trustless Work (`0.30%`): **`0.0030000 USDC`** (`0.0012 + 0.0018 USDC`).
     - Comisión TRAMA (`0.00%`): **`0.0000000 USDC`**.
     - Neto exacto recibido por el prestador: **`0.9970000 USDC`** (`0.3988000 + 0.5982000 USDC`).
   - Coherencia total UI ↔ Pre-Firma ↔ On-Chain: tanto `/nuevo` como la barra lateral financiera y el modal de autorización previa a la firma calculan dinámicamente las deducciones desde `platformFeeBps` del acuerdo (`0.3% Trustless Work · 0% TRAMA`, manteniendo compatibilidad exacta con acuerdos históricos que tengan `platformFeeBps = 100`).
3. **Verificación en vivo sobre Stellar Testnet (`docs/evidence/ola4a-zero-fee-reconciliation.json`):**
   - Contrato oficial TW V2 desplegado con `platformFeeBps = 0`: **`CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY`** ([Trustless Work Viewer](https://viewer.trustlesswork.com/testnet/v2/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY))
   - Smart Accounts (`C...` con Lazy Deploy y `0 XLM`): Contratante `CDQLLOKXMC36GOBNFSQXDEWRF76KR6F2IKATYZEGPCMYENHCGVNQ6UM6` ↔ Fotógrafa `CAFGZEPO3X3QSDGCSIMLMD6GE2V5JR4AR7L2YTH7ABYRHPFYTM2SEZYM`
   - Hashes verificados:
     - Fondeo 1-Tx Factory (`1.00 USDC`): `4f5f7c03ea02fb0db4e599630f1ece5f8dd0cf7a6ec7aa0ad82ba2386e54a5a1`
     - Check-in PIN/QR Hito 1: `f42008713b212e96fd7103e130ba3c706d7c0715d2c1e9bcb56448930ffb92ed`
     - Aprobación y liberación Hito 1 (`0.3988 USDC` netos): `3514504c46deed054165d5ec2d6b0652020cb5a1cf7da1d97e20cff531149ddd`
     - Evidencia `SHA-256` Hito 2: `8e590710df9b3d37279502772f86760adb6782492754b1285a7dcbcec7d1efa9`
     - Aprobación y liberación Hito 2 (`0.5982 USDC` netos): `817560a66b5706cb68e1537bff1e2ec5bca976570346bd45a8de2e7c1fe4c9c2`
   - Saldo final `USDC SAC` de la fotógrafa on-chain: **`9,970,000` stroops (`0.9970000 USDC`)** · Saldo remanente en escrow: **`0` stroops (`0.00 USDC`)** · Costo neto Soroban patrocinado en las 7 transacciones (incluyendo 2 despliegues de Smart Account): **`0.0983466 XLM`**.

---

## 4. Validación Focalizada de Seguridad Previa a Publicación (Sección 8)

| Control verificado en Ola 4A | Resultado | Evidencia técnica |
| :--- | :--- | :--- |
| **1. Ausencia total de secretos en historial Git y árbol de trabajo** | **APROBADO (`0` hallazgos)** | `node scripts/audit-git-hygiene.mjs` escaneó `2.75 MB` de `git log --all -p` y `131` archivos rastreados/no ignorados sin detectar semillas `S...`, `.env`, URLs de Neon ni API keys reales. |
| **2. Aislamiento criptográfico entre sesiones de Demo Guiada** | **APROBADO** | Cada sesión genera un `sessionToken` aleatorio de 256 bits (`SHA-256` en `demo_sandbox_sessions`) y dos keypairs Testnet efímeros exclusivos (`client` y `provider`). Un token de la Sesión A intentando firmar por la Sesión B es rechazado con `SANDBOX_SIGNER_FORBIDDEN` (`HTTP 403`). |
| **3. Claves de demostración protegidas del lado servidor** | **APROBADO** | `TestnetSandboxWalletAdapter` jamás envía semillas `S...` al navegador; los secretos efímeros se almacenan cifrados con `AES-256-GCM` en servidor y solo firman XDR pertenecientes a acuerdos marcados `isSandbox = true`. |
| **4. Expiración, reinicio y liquidación segura de `Pool C` en acuerdos Demo** | **APROBADO (Reforzado en Ola 4B)** | `cleanupExpiredOrResetSandboxSessions` + `settleAbandonedFundedSandboxEscrow` en `src/adapters/stellar/demo-sandbox-service.ts`: (a) acuerdos Demo **no fondeados o ya liquidados** liberan su reserva `Pool C` (`released`) y cancelan borradores huérfanos; (b) acuerdos Demo **fondeados con hitos pendientes** **jamás liberan prematuramente su reserva `Pool C`** ni purgan su semilla de sesión `demo_sandbox_sessions`, sino que ejecutan liquidación oficial TW V2 (`dispute_milestone` firmado por `clientKp` + `resolve_dispute` 100% reembolso firmado por `TRAMA_TESTNET_RESOLVER_SECRET`), marcando `Pool C` como `settled` únicamente tras liquidar los fondos on-chain; (c) acuerdos reales (`isSandbox = false`) jamás se tocan. |
| **5. Protección contra automatización abusiva de demos y patrocinio** | **APROBADO** | `checkRateLimit` persistente en PostgreSQL (`demo-init` 6/h por IP, límites por operación y por acuerdo, techo diario dinámico configurable `Pool A/B/C` y circuit breaker `85% / 95%`). |
| **6. Autorización estricta por rol e idempotencia anti-doble envío** | **APROBADO** | Validación por rol en `AgreementService` + `require_auth` on-chain en Soroban + deduplicación `SHA-256` en `sponsored_operations_ledger` + reconciliación RPC previa a reintentos (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING`). |
| **7. Protección de diagnósticos económicos y cero PII on-chain** | **APROBADO** | `GET /api/diagnostics/economics` exige `Authorization: Bearer <TRAMA_DIAGNOSTICS_TOKEN>` (`HTTP 401` sin token válido). On-chain solo se anclan compromisos `s256:<base64url>` y etiquetas opacas (`chk:ok`), cero datos personales. |
| **8. Bloqueo estricto contra uso de infraestructura Testnet en Mainnet** | **APROBADO** | `assertTestnetOnlyExecution()` bloquea cualquier invocación de faucet, patrocinio o sandbox si `NEXT_PUBLIC_STELLAR_NETWORK !== 'TESTNET'` o si el passphrase difiere de `Test SDF Network ; September 2015` (`NON_TESTNET_FORBIDDEN`). |

### 4.1 Declaración Transparente sobre Devoluciones y Dependencia del Árbitro Externo (`dispute_resolver`)

TRAMA **no custodia fondos ni promete recuperación automática unilateral de fondos bloqueados en escrow**:
1. **Antes del fondeo (`fundingConfirmedAt = null`):** El acuerdo puede cancelarse bilateralmente off-chain sin fondos comprometidos.
2. **Después del fondeo en Trustless Work Multi-Release V2:**
   - `withdraw_remaining_funds` en el contrato oficial TW V2 **no permite retirar unilateralmente fondos asignados a hitos pendientes** mientras existan hitos sin resolver.
   - Si un servicio no se ejecuta o vence un plazo pactado y las partes no liberan el hito, la devolución total o parcial al contratante (`approver`) requiere invocar **`dispute_milestone`** (firmado por cualquiera de los roles participantes) seguido de **`resolve_dispute`** firmado criptográficamente por la cuenta designada como **`dispute_resolver`** en el contrato al momento de su inicialización.
   - **Consecuencia de indisponibilidad del árbitro:** Si la clave del `dispute_resolver` designado perdiera acceso o quedara indisponible durante una disputa abierta, TRAMA no posee ninguna puerta trasera administrativa (`backdoor`) ni capacidad custodial para mover o rescatar esos fondos del contrato Soroban. En una futura operación comercial en Mainnet, el rol `dispute_resolver` deberá asignarse a un esquema multisig institucional / comité de arbitraje con respaldo operativo y SLA definido.
