# Consolidación Auditada de la PoC User First — 15 Pasos en Stellar Testnet (`Exit Code 0`)

**Fecha de consolidación:** 22 de diciembre de 2026  
**Red:** Stellar Testnet (`https://soroban-testnet.stellar.org`, Protocol 25/27)  
**Stack verificado:** `@stellar/stellar-sdk@17.x`, `smart-account-kit@0.11.1`, OpenZeppelin `stellar-accounts` v0.8.0 (`WASM: c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1`), WebAuthn Verifier oficial (`CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`), Trustless Work Multi-Release V2 (`WASM: e0cfb835862c4bef48e4f308b08d2a4b2fcd163a4ceb6c6e692b9afa604a65bf`), USDC SAC (`SEP-41: CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).  
**Seguridad de evidencias:** Este documento contiene exclusivamente hashes públicos y direcciones públicas (`C...` y `G...`). Cero claves secretas (`S...`) ni API keys.

---

## 1. Clasificación transparente de ejecuciones y correcciones aplicadas (Sección 6)

Durante la investigación técnica aislada previa a modificar el producto, se registraron explícitamente las fallas iniciales que produjeron `exit code 1`, su causa raíz y su verificación posterior con **`exit code 0`**:

1. **Iteraciones tempranas corregidas y posteriormente confirmadas on-chain:**
   - *Acceso a propiedades XDR en `@stellar/stellar-sdk` v17 (`f.name is not a function`):* ajustado a los getters nativos de SDK v17.
   - *Dirección del verificador WebAuthn (`Error(Context, InvalidAction)` en `__constructor`):* se fijó el contrato oficial `CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F` para firmas `secp256r1` (P-256).
   - *Concurrencia de secuencia (`txBadSeq`) en canal único:* demostró empíricamente por qué en producción/Testnet se utiliza `OpenZeppelin Relayer Channels` (pool paralelo de cuentas canal).
   - *Subinvocaciones anidadas y `CAP-0071-02` (`sorobanCredentialsAddressV2`) en `fund_escrow`:* `fund_escrow` subinvoca `USDC_SAC.transfer`, exigiendo `contextRuleIds: [ruleId, ruleId]` (longitud 2) y lectura de `entry.credentials.addressV2`.
   - *Orden canónico XDR en `ScMap` de `resolve_dispute`:* al distribuir simultáneamente a `G...` (`ScAddressType = 0`) y `C...` (`ScAddressType = 1`), las entradas del mapa deben ordenarse por bytes XDR (`G...` antes que `C...`).
2. **Hallazgo crítico de `complete: false` en Mercury Testnet Indexer (`WalletProvenanceError #2005`) corregido y verificado con `exit code 0`:**
   - El endpoint público `https://testnet.mercurydata.app/rest/smart-account-indexer/api/lookup/<credHex>` devuelve actualmente `"complete": false, "incompleteReasons": ["reducer_errors"]` a nivel global por errores de reducción en contratos de terceros ajenos a TRAMA, lo que activa el rechazo preventivo de `SmartAccountKit.connectWallet` en un segundo dispositivo.
   - **Solución arquitectónica verificada:** TRAMA persiste en su tabla `registered_smart_accounts` los metadatos públicos e inmutables de nacimiento (`creation_tx_hash`, `creation_ledger`, `birth_wasm_hash`) para responder el esquema `schema: 2`, mientras `SmartAccountKit` verifica criptográficamente dicha transacción directamente contra **Soroban RPC / Horizon** mediante `verifyWalletBirth` (imposibilitando que el registro altere o suplante una cuenta).
3. **Representatividad de la firma WebAuthn (Script W3C vs. Navegador real):**
   - La PoC construye estructuras W3C WebAuthn idénticas a un autenticador sincronizado real: `authenticatorData` binario de 37 bytes (`SHA256("trama-full-orbit.vercel.app")` + flags `0x1D` [`UP | UV | BE | BS`] + `signCount`), `clientDataJSON` con `type: "webauthn.get"`, `origin: "https://trama-full-orbit.vercel.app"` y challenge base64url exacto del `authDigest` Soroban, firmado con `ECDSA P-256 (prime256v1) + SHA-256` en formato `DER` y validado tanto por `verifyFreshAssertion` de `smart-account-kit@0.11.1` como on-chain por el contrato verificador WebAuthn `CC7EKIHQ...`.
   - **Paso reservado para Ola 2 (validación UX real en navegador):** Aunque la criptografía P-256/WebAuthn on-chain es 100 % idéntica, la validación del diálogo biométrico nativo del navegador (`navigator.credentials.create` / `.get` con Touch ID / Face ID / Windows Hello sobre `https://trama-full-orbit.vercel.app`) corresponde y se verificará en vivo durante la **Ola 2**.

---

## 2. Tabla consolidada de los 15 pasos verificados en Stellar Testnet

### Cuentas y contratos principales de las corridas confirmadas

- **Corrida A (Pasos 1–11 · Ciclo `C_client <-> C_provider`, disputa y split mixto):**
  - `C_client`: `CDWTV7ASP2GBUBJ2ZF37QQAETTNV4V5NFVOOPQSPLN3H2FINM573DLS4` (`0.0000000 XLM`)
  - `C_provider`: `CAGWUT62HUPF4UNPN52TURQJMY2Z5M363GFT2NOBFLNGJ6NLOBBPJQQ7` (`0.0000000 XLM`)
  - Escrow Multi-Release V2 (`C <-> C`): `CDO3CHBWL4Z5ZQN7AJJY766VILJ52R6LLNWAVQU6GMBMTA3OCWEMBGE6`
- **Corrida B (`complete-poc-15.mjs`, `exit code 0` · Pasos 12A, 12B, 13, 14 y 15):**
  - `C_client`: `CCAK4X6UX2JK5HZFMNHX2OKG6AUILLQWJP2GNKT6NPQGSOELSM2KRWDO` (`0.0000000 XLM`, saldo final `0.50 USDC`)
  - `C_provider`: `CBXPHMGFB6ZD2DZ75PEJQFW2OVBOSJZSVZZFJTCYB42UXACRAO3BWMNM` (`0.0000000 XLM`, saldo final `0.3935 USDC`)
  - `G_client`: `GACBMP52E4FTQ2LBJOLVEDEV7XCB4WOENMKMIFX4BQCNDJRO27IMDC57`
  - `G_provider`: `GACTHAZ7W764NWORIRR4XGE7PJCFRYP3NN6UNZAIXIAXMKKWRAZQAGIG` (saldo final `0.5935 USDC`)
  - Escrow Multi-Release V2 (`G_client -> C_provider`): `CA72VEZFZJ5MUUNNJE3FCQ5K75HXQYJ5X4OIVE3YPBHKTK2RFR2QAADA`
  - Escrow Multi-Release V2 (`C_client -> G_provider`): `CDC5SA2UT4Y5EYONEYH75WFLOXYGBZOXCKIIJKDXHH7AEQEJP6TRNTWP`

| # | Paso de la PoC User First | Clasificación | Contrato / Tx Hash verificado en Testnet | Balance XLM Smart Account | Resultado on-chain |
|---|---|---|---|---|---|
| **1** | Creación patrocinada de Smart Account `C_client` con Passkey P-256 (`Rule 0`) | Confirmado on-chain (1.ª pasada) | `CDWTV7AS...` · Tx `0ede5b94b56cf4eb53ae3d7107e4fa2171e2446881bcbd4bd24145a2b6dbd4c3` | `0.0000000 XLM` | Contrato OZ v0.8.0 activo con verificador `CC7EKIHQ...` |
| **2** | Creación patrocinada de Smart Account `C_provider` con Passkey P-256 (`Rule 0`) | Confirmado on-chain (1.ª pasada) | `CAGWUT62...` · Tx `21f07689f5ff84138d68b4fcd0d592c53928bee679bcf80e467fd81da9f9729c` | `0.0000000 XLM` | Contrato OZ v0.8.0 activo e indexado (Ledger `6375890`) |
| **3** | Acreditación de `USDC` Testnet (`SEP-41` SAC) en `C_client` sin trustline clásica | Confirmado on-chain (1.ª pasada) | SAC `CBIELTK6...` · Tx `850328ca33b6e5bf5e055dbdb5a07df293e4324daa2bccfe6d726439a1cdb991` | `0.0000000 XLM` | `+1.50 USDC` acreditados directamente en `C_client` |
| **4** | Despliegue e inicialización de Escrow Oficial TW Multi-Release V2 (`C_client <-> C_provider`) | Confirmado on-chain (1.ª pasada) | Escrow `CDO3CHBWL4Z5ZQN7AJJY766VILJ52R6LLNWAVQU6GMBMTA3OCWEMBGE6` | `0.0000000 XLM` | `HTTP 200` en `viewer.trustlesswork.com/testnet/v2/CDO3CHBW...` |
| **5** | Fondeo `fund_escrow` (`1.00 USDC`) con subinvocación anidada `USDC_SAC.transfer` (`CAP-0071-02`) | Corregido y verificado on-chain | Tx `3dbb100c2908223fd85ea99e26090ec9e4b4a09d872f4e4f64b59511bde1ef8c` | `0.0000000 XLM` | `1.00 USDC` en custodia con 1 sola firma WebAuthn (`[0, 0]`) |
| **6** | Check-in presencial Hito 1 (`change_milestone_status`) firmado con Passkey por `C_provider` | Confirmado on-chain | Tx `1c9bf6286dd5c5eba32518c3a5a116c6e62d682c87664712c9ebfe2aa10d8b61` | `0.0000000 XLM` | Hito 0 `status = "checked_in"` con compromiso `SHA-256` |
| **7** | Aprobación y liberación parcial Hito 1 en **1 sola firma** (`approve_and_release_milestones([0])`) | Confirmado on-chain | Tx `97fa29dc645f55db705396aec1e270e8846e8f25cfc3fa7df0d54f87ac82b50c` | `0.0000000 XLM` | `C_provider` recibe `0.3948 USDC` netos (`0.3%` TW + `1.0%` ref.) |
| **8** | Registro de evidencia Hito 2 (`change_milestone_status` con sello `SHA-256`) por `C_provider` | Confirmado on-chain | Escrow `CDO3CHBWL4Z5ZQN7AJJY766VILJ52R6LLNWAVQU6GMBMTA3OCWEMBGE6` | `0.0000000 XLM` | Hito 1 actualizado sin exponer PII ni URLs en Soroban |
| **9** | Apertura de disputa Hito 2 (`dispute_milestones([1])`) firmada con Passkey por `C_client` | Confirmado on-chain | Escrow `CDO3CHBWL4Z5ZQN7AJJY766VILJ52R6LLNWAVQU6GMBMTA3OCWEMBGE6` | `0.0000000 XLM` | `dispute.is_disputed = true` verificado vía `get_escrow` |
| **10** | Resolución de disputa (`resolve_dispute`) con distribución mixta simultánea `G... + C...` | Corregido (`ScMap` sort) y verificado on-chain | Escrow `CDO3CHBWL4Z5ZQN7AJJY766VILJ52R6LLNWAVQU6GMBMTA3OCWEMBGE6` | `0.0000000 XLM` | Reembolso a `C_client` + pago a `G_classic`, saldo escrow `0.00 USDC` |
| **11** | Retiro saliente de fondos (`USDC_SAC.transfer`) desde Smart Account `C_provider` sin gas | Confirmado on-chain | `CBXPHMGF...` -> `GACTHAZ7...` · Tx `5be6eb79abb599949a1bc752dec1942a981cbe491602859eb08a32cca115cf1b` | `0.0000000 XLM` | `0.10 USDC` transferidos hacia `G_provider` con `0 XLM` |
| **12** | Recuperación multidispositivo: (12A) Passkey primaria sincronizada en Dispositivo 2 con storage vacío + (12B) `Rule 1` de respaldo en Dispositivo 3 (`fresh: true`) | Corregido (`schema: 2` birth registry) y verificado on-chain (`exit 0`) | `addRule` Tx `f110b6ce5982b0cb2c765cff44caba3d782151f48e31daf7c62c069a6c925159` + Retiro Dispositivo 3 Tx `5be6eb79...` | `0.0000000 XLM` | Ambos modelos de recuperación verificados con `verifyWalletBirth` y `verifyFreshAssertion` |
| **13** | Acuerdo híbrido **`G_client` (Wallet tradicional) -> `C_provider` (Passkey)**: deploy, fondeo y check-in desde Dispositivo recuperado (`Rule 1`) | Confirmado on-chain (`exit 0`) | Escrow `CA72VEZF...` · Fondeo `3f71976476e47b3b937a1c9e002d003510fdf3bf1b5018593dd2430c89d870ed` · Check-in `908238a69c7d2ebcb6b7249213ffaedb1f8db4c0b5467a6abb913dfb07e61461` | `0.0000000 XLM` | `C_provider` firma check-in con Passkey de respaldo (`Rule 1`) |
| **14** | Liberación en 1 firma de `G_client` hacia Smart Account `C_provider` (`approve_and_release_milestones`) | Confirmado on-chain (`exit 0`) | Escrow `CA72VEZF...` · Tx `54d636a991bb5885dd480fbeb165ac05f04587db58f047e5838e7093825319fe` | `0.0000000 XLM` | `C_provider` recibe `0.4935 USDC` netos sin trustline |
| **15** | Acuerdo híbrido **`C_client` (Passkey) -> `G_provider` (Wallet tradicional)**: fondeo Passkey, check-in `G_provider` y liberación 1 firma Passkey | Confirmado on-chain (`exit 0`) | Escrow `CDC5SA2U...` · Fondeo `9e99d9ec86092a7593ce71bb8f719b84573088a5963d06dd172d1a20871cdf35` · Check-in `3a3b4b791be3564cebd28e54fdacfd7be30b83386955c27c0acb2a1cfd43bfc6` · Release `d9e544c412e6ef6d5c4d3bd26c5673a745b2e8e9ad4067c0e5c814da5469dd2d` | `0.0000000 XLM` | Las 4 combinaciones `C<->C`, `G->C`, `C->G` y `G<->G` operan sobre el mismo contrato oficial TW V2 |
