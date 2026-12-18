# INTEGRATIONS.md — Evaluación Técnica del Ecosistema Stellar

Este documento resume la investigación técnica de las herramientas evaluadas sobre documentación oficial y **Stellar Raven MCP**, definiendo qué se adopta en el MVP, qué pasa a fases posteriores y qué se descarta.

---

## Resumen ejecutivo de selección

| Herramienta | Veredicto | Fase | Rol en TRAMA |
| :--- | :--- | :--- | :--- |
| **Stellar + Soroban + Stellar RPC** | **ADOPTADO** | **P0** | Red de liquidación, simulación/verificación de transacciones y patrocinio `FeeBump`. |
| **USDC (Emisor clásico + SAC SEP-41)** | **ADOPTADO** | **P0** | Activo único de custodia y pago protegido. |
| **Trustless Work (`multi-release`)** | **ADOPTADO** | **P0** | Infraestructura de escrow no-custodial por hitos, roles y resolución de disputas. |
| **Wallets `G...` Embebidas + Stellar Wallets Kit v2** | **ADOPTADO** | **P0** | Firma compatible con XDRs de Trustless Work y experiencia móvil con comisiones patrocinadas. |
| **Smart Account Kit (OpenZeppelin `C...`) + OZ Relayer** | **DIFERIDO (con Spike)** | **P2** | Evolución a Smart Wallets con Passkeys WebAuthn una vez validado el puente con Trustless Work. |
| **Passkey Kit (`stellar/passkey-kit`) + Launchtube** | **DESCARTADO** | — | Contrato sin auditoría independiente y servicio `Launchtube` oficialmente retirado/archivado. |
| **Reflector Oracle (`SEP-40` FX Pulse)** | **ADOPTADO (Solo lectura)** | **P1** | Cotización referencial `USD/CLP` al crear acuerdos (nunca para re-precio dinámico dentro del escrow). |
| **Gaian Network** | **DESCARTADO PARA CHILE/P0** | — | Sin rieles bancarios `CLP` verificados en Chile ni auditoría pública; sustituido por interfaz estándar `SEP-24`. |

---

## 1. Stellar, Soroban y USDC

### Capacidades verificadas
- **SDK y Runtime:** `@stellar/stellar-sdk` v16+ requiere **Node.js 22+**, unifica `@stellar/stellar-base` dentro del paquete principal y opera con ESM y `fetch` nativo.
- **Consulta y verificación (`Stellar RPC` vs. `Horizon`):**
  - **Stellar RPC** (`https://soroban-testnet.stellar.org` en Testnet) es la interfaz recomendada para proyectos con contratos Soroban (`simulateTransaction`, `sendTransaction`, `pollTransaction`, `getTransaction`, `getEvents`, `getLedgerEntries`).
  - **Restricción crítica:** los nodos RPC estándar retienen `getTransaction` y `getEvents` por **~7 días**. TRAMA mitiga esto persistiendo cada recibo y evento confirmado en PostgreSQL (`chain_audit_events`) al instante y usando `getLedgerEntries` / Horizon como respaldo.
- **Doble representación de USDC en Stellar:**
  - **Emisor clásico (`G...`):** requerido para establecer trustlines (`ChangeTrust`) en cuentas clásicas `G...`. En Testnet: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (fondeo manual vía faucet web de Circle con CAPTCHA).
  - **Stellar Asset Contract (`SAC`, `C...`, interfaz `SEP-41`):** contrato invocado por los escrows de Soroban.
    - Testnet SAC `USDC`: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
    - Mainnet SAC `USDC`: `CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`
  - Si un destinatario `G...` carece de trustline `USDC`, la transferencia falla (`op_no_trust`). TRAMA automatiza la verificación y creación patrocinada de dicha trustline en el onboarding.

---

## 2. Trustless Work

### Capacidades verificadas
- Plataforma **Escrow-as-a-Service** no-custodial sobre contratos inteligentes Soroban, auditada por **Runtime Verification** (septiembre 2025).
- **Modalidades:**
  - `single-release`: un único desembolso al completar la totalidad del acuerdo.
  - `multi-release`: múltiples hitos independientes con montos, estados, evidencias/hashes, aprobaciones, liberaciones y disputas por hito. **Seleccionado como estándar para TRAMA** porque soporta tanto acuerdos de 1 hito como esquemas con check-in/reserva + entrega final.
- **Modelo de roles:**
  - `serviceProvider` / `receiver`: ejecuta el servicio, marca avance de hito (`change-milestone-status`) y recibe los fondos liberados.
  - `approver`: verifica la evidencia y firma la aprobación del hito (`approve-milestone`).
  - `releaseSigner`: autoriza la liberación efectiva de fondos (`release-milestone-funds`).
  - `disputeResolver`: árbitro designado para resolver disputas (`dispute-escrow` / `resolve-dispute`).
  - `platformAddress`: cuenta receptora de la comisión configurada para la plataforma.
- **API y SDK:**
  - Entornos REST: Testnet (`https://dev.api.trustlesswork.com` v1 / `https://beta.api.trustlesswork.com` v2 Beta) y Mainnet (`https://api.trustlesswork.com`).
  - SDK React: `@trustless-work/escrow` y bloques UI `@trustless-work/blocks`.
  - Flujo de firma: los endpoints REST devuelven una transacción sin firmar (`unsignedTransaction` en v1 / `unsignedXdr` en v2) que debe ser inspeccionada, firmada por la llave del rol correspondiente y enviada a la red.

---

## 3. Passkey Kit, Smart Account Kit y Compatibilidad con Trustless Work

### Hallazgos oficiales sobre Smart Wallets en Stellar
La documentación oficial de Stellar (`/docs/build/guides/contract-accounts/smart-wallets`) distingue dos SDKs hermanos **incompatibles entre sí**:

1. **`passkey-kit` (`github.com/stellar/passkey-kit`):** utiliza un mapa plano de firmantes. Su propio repositorio y la documentación oficial advierten que **no cuenta con auditoría de seguridad independiente**. Además, **`Launchtube` (`stellar/launchtube`) —el relayer asociado históricamente— fue retirado y archivado**.
2. **`smart-account-kit` (`github.com/stellar/smart-account-kit`):** despliega contratos **OpenZeppelin Smart Account** auditados (`OpenZeppelin/stellar-contracts`) con reglas de contexto, políticas y soporte WebAuthn `secp256r1` (`CAP-0051`), operando junto a **OpenZeppelin Relayer (Stellar Channels)** (`https://channels.openzeppelin.com/testnet` en Testnet; Docker auto-alojado en producción).

### Diagnóstico de compatibilidad: Trustless Work vs. Smart Wallets (`C...`)
- Las Smart Wallets basadas en Passkeys son **contratos Soroban (`C...`)**, no cuentas clásicas Ed25519 (`G...`).
- En el protocolo Stellar, una cuenta `C...` autoriza invocaciones internas mediante `__check_auth` (`SorobanAuthorizationEntry`), pero **no tiene número de secuencia ni puede actuar como `sourceAccount` externo de un `TransactionEnvelope` ni pagar comisiones XLM por sí misma** (requiere una cuenta `G...` envolvente provista por un relayer).
- Por su parte, la **API REST de Trustless Work** solicita una llave pública `G...` en el parámetro `signer` (y en la configuración estándar de roles) para consultar la cuenta en red y construir el `unsignedTransaction` / `unsignedXdr`.
- **Conclusión técnica:** conectar Smart Wallets `C...` directamente contra la API REST actual de Trustless Work **no es plug-and-play**. Hacerlo requiere:
  1. Validar si Trustless Work API v2 soporta cuentas `C...` en roles separando el `G...` pagador de fees, o
  2. Invocar directamente los métodos del contrato Soroban de Trustless Work vía Stellar RPC firmando `SorobanAuthorizationEntry` con `smart-account-kit` y enviando por OpenZeppelin Relayer (verificando que el indexador de Trustless Work registre correctamente dichos eventos).
- **Decisión para TRAMA:** en **P0** se utilizan cuentas `G...` 100% compatibles con Trustless Work (abstraídas en móvil mediante signer embebido no-custodial + `FeeBumpTransaction` patrocinada por TRAMA + opción `Stellar Wallets Kit v2`), dejando `smart-account-kit` (`C...`) para **P2** tras un spike acotado, y descartando `passkey-kit`/`Launchtube`.

---

## 4. Evaluación de Gaian

### Capacidades investigadas
- **Producto y API:** plataforma de orquestación de pagos con stablecoins hacia códigos QR bancarios locales (`https://developer.gaian.network`). Dispone de entorno sandbox (`https://sandbox.gaian.network`) y producción (`https://api.gaian.network`) autenticados con HMAC-SHA256, SDK Node.js (`@gaian-network/sdk`), widgets web/móvil, flujo *quote-first* (cotización bloqueada ~120 s) y enlaces de **Hosted KYC** o envío programático de KYC.
- **Foco geográfico y madurez en Stellar:** empresa con sede en Vietnam, adjudicataria de SCF #46 (USD 57.600 adjudicados, primer tramo de USD 5.760 desembolsado; sin auditoría registrada en el directorio de seguridad Soroban). Su implementación productiva verificada conecta `USDC`/`USDT` con rieles QR del Sudeste Asiático (**Vietnam VietQR `VND`, Tailandia PromptPay `THB`, Filipinas GCash `PHP`**).
- **Disponibilidad en Chile (`CLP`):** aunque perfiles generales mencionan América Latina como región de expansión, **no existe evidencia pública verificada de rieles bancarios chilenos activos (transferencias TEF, CuentaRUT, Khipu) ni liquidación `CLP` operativa en producción**.

### Veredicto sobre Gaian
- **No viable para el MVP ni para operación inicial en Chile.** Acoplar TRAMA al SDK propietario de Gaian introduciría dependencia de un proveedor sin cobertura local comprobada en Chile.
- **Estrategia adoptada:** definir un puerto agnóstico `RampPort` alineado con los estándares nativos de Stellar **SEP-24 (Hosted Deposit/Withdrawal)**, **SEP-10 / SEP-45 (Auth)** y **SEP-12 (KYC)**. En **P0 (Testnet)** se opera con faucet/mock de rampa claramente identificado; en **P1 (Mainnet Chile)** se evalúan anchors SEP-24 y rieles con liquidez `CLP` real verificada.

---

## 5. Evaluación de Reflector

### Capacidades investigadas
- Oráculo descentralizado nativo de Soroban compatible con **SEP-40**, gobernado por operadores del ecosistema Stellar y con múltiples auditorías públicas (OtterSec, Certora, Code4rena).
- Opera un contrato vivo **Foreign Exchange Rates Pulse Oracle** (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC` en Mainnet) con base `USD`, precisión de `14` decimales, actualización cada 5 minutos y soporte explícito para **Peso Chileno (`CLP`)**.

### Caso de uso concreto y límites en TRAMA
- **Dónde NO usarlo:** nunca acoplar la liberación on-chain del escrow a un recálculo dinámico de tipo de cambio. Si el precio del dólar varía entre el fondeo y el evento, un escrow con monto fijo en `USDC` podría quedar sub-colateralizado, además de añadir superficie de riesgo innecesaria.
- **Dónde SÍ aporta valor (P1):** lectura *read-only* desde backend (`FxRatePort`) al momento de redactar el Smart Brief para traducir un presupuesto negociado en `CLP` a un monto nominal fijo en `USDC` a custodiar, guardando en el snapshot del acuerdo la tasa referencial utilizada y su marca de tiempo.

---

## 6. Fuentes oficiales consultadas

- Stellar Docs — Smart Wallets & Passkeys: https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets
- Stellar Docs — OpenZeppelin Relayer: https://developers.stellar.org/docs/tools/openzeppelin-relayer
- Stellar Docs — Stellar RPC: https://developers.stellar.org/docs/data/apis/rpc
- Stellar Docs — Custom SAC Admin & Assets: https://developers.stellar.org/docs/build/guides/tokens/custom-sac-admin
- JavaScript Stellar SDK (`@stellar/stellar-sdk`): https://stellar.github.io/js-stellar-sdk/
- Stellar Official Agent Dev Skills: https://github.com/stellar/stellar-dev-skill
- Stellar Smart Account Kit: https://github.com/stellar/smart-account-kit
- OpenZeppelin Stellar Contracts: https://github.com/OpenZeppelin/stellar-contracts
- OpenZeppelin Relayer Stellar Channels Guide: https://docs.openzeppelin.com/relayer/guides/stellar-channels-guide
- Trustless Work Official Docs: https://docs.trustlesswork.com/
- Trustless Work GitHub: https://github.com/Trustless-Work
- Trustless Work Security Audit (Runtime Verification): https://sorobansecurity.com/report/64
- Gaian Developer Portal: https://developer.gaian.network
- Reflector Network Docs: https://reflector.network/docs
- Stellar Ecosystem Proposals (SEP-10, SEP-12, SEP-24, SEP-40, SEP-41, SEP-45): https://github.com/stellar/stellar-protocol/tree/master/ecosystem
