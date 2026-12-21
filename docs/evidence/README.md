# TRAMA — Dossier de Evidencias Verificables (`v0.2.0-testnet`)

Este directorio consolida las evidencias técnicas, contratos inteligentes, hashes completos de transacciones, capturas verificadas, auditoría de asociación en BackOffice y resultados de pruebas de **TRAMA** operando sobre **Stellar Testnet**.

- **URL pública:** https://trama-stellar.vercel.app/
- **Video oficial (con subtítulos en inglés):** https://youtu.be/DtUXC-0QxhE
- **Red operativa única:** Stellar Testnet (`Test SDF Network ; September 2015`, RPC `https://soroban-testnet.stellar.org`)
- **Activo de custodia:** `USDC` Testnet (SAC `SEP-41`: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`)

---

## 1. Capturas verificadas de la aplicación y del protocolo

Las capturas versionadas en [`./screenshots/`](./screenshots/) documentan el flujo mobile-first y la verificación externa en el visor oficial de Trustless Work:

1. **`01-landing-dual-demo.png`** — Landing editorial mobile-first con referencia informativa `USD/CLP` en vivo vía Reflector (`SEP-40`) y selector de dos experiencias públicas (**Experiencia A: Demo sin wallet de solo lectura** y **Experiencia B: Flujo interactivo con wallet propia en Stellar Testnet**).
2. **`02-demo-readonly-custody.png`** — Recorrido de solo lectura del acuerdo con fondos activos en custodia (`0.65 USDC` en custodia, `0.35 USDC` liberados tras Check-in con PIN, desglose transparente de costos y selector rápido entre casos de demostración).
3. **`03-hybrid-onchain-audit.png`** — Auditoría cruzada en tiempo real contra `soroban-testnet.stellar.org` (`0.65 USDC` en contrato SAC) y confirmación del indexador oficial de Trustless Work (`Asociado a TRAMA en BackOffice (scope: mine)`).
4. **`04-sdk-receipts-1sig.png`** — Recibos persistidos en PostgreSQL ejecutados mediante `@trustless-work/escrow-js`, incluyendo la acción combinada **Aprobación y liberación de pago en 1 sola firma** y enlaces a Trustless Work Viewer y Stellar Expert.
5. **`05-trustless-work-viewer.png`** — Contrato `CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB` auditado directamente en `https://viewer.trustlesswork.com`.
6. **`06-create-agreement-smart-brief.png`** — Formulario mobile-first (*Smart Brief Fotografía de Evento*) con dos hitos verificables en `USDC` y equivalencia informativa en pesos chilenos (`CLP`).
7. **`07-vercel-public-deployment-live.png`** — Despliegue público en `https://trama-stellar.vercel.app` ejecutando en vivo la verificación contra `soroban-testnet.stellar.org` y `Trustless Work BackOffice (scope: mine)` sobre el caso en custodia activa (`0.65 USDC`).
8. **`08-public-interactive-e2e-settled.png`** — Acuerdo interactivo creado, fondeado y liquidado al 100% (`CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ`) desde dos sesiones independientes directamente contra `https://trama-stellar.vercel.app` y `trama-stellar-db` (Neon PostgreSQL gratuito en Vercel).

---

## 2. Arquitectura híbrida implementada

```mermaid
flowchart TD
  UI["Frontend Mobile-First (Next.js 15 + React 19)"]
  SWK["WalletAuthPort · Stellar Wallets Kit v2 (Firmas del lado cliente)"]
  API["Rutas API TRAMA + XDR Firewall + PIN AES-256-GCM"]
  SDK["Ruta Principal: @trustless-work/escrow-js (Core API v2 · X-TW-Platform: trama)"]
  RPC["Ruta Complementaria: Stellar Soroban RPC (Verificación independiente + FeeBump + futuras Smart Accounts C...)"]
  REF["FxRatePort · Reflector SEP-40 (Solo lectura referencial USD/CLP)"]
  PG["PostgreSQL 16 + Drizzle ORM (Recibos >7 días + Compromisos SHA-256)"]

  UI --> SWK
  UI --> API
  API --> SDK
  API --> RPC
  API --> REF
  API --> PG
```

- **Ruta principal (`@trustless-work/escrow-js` `1.0.0-beta.4`):** construye y envía transacciones contra `https://beta.api.trustlesswork.com` usando `TRUSTLESS_WORK_API_KEY` exclusivamente del lado servidor, atribuyendo los contratos al tenant de TRAMA (`X-TW-Platform: trama`) e inyectando automáticamente la cuenta oficial de comisiones de Trustless Work (`0.3%` / `30 bps`, sin cuentas aleatorias).
- **Ruta complementaria (`Soroban RPC`):** verifica de forma independiente el estado del contrato (`get_escrow`) y su balance real en el contrato SAC `USDC` antes y después de operaciones críticas, resuelve lecturas ante lag del indexador (`STELLAR_TX_SUBMITTED_INDEXER_LAGGING` sin reintentar ni duplicar escrituras), patrocina comisiones de red con `FeeBumpTransaction` cuando corresponde y preserva compatibilidad para futuras Smart Accounts `C...`.
- **Seguridad y privacidad:**
  - **Cero PII en blockchain:** on-chain solo viajan direcciones, montos en stroops, estados e identificadores opacos o compromisos `SHA-256(canonical_payload || salt)`.
  - **XDR Firewall criptográfico:** valida estructura de transacción, red (`Test SDF Network ; September 2015`), cuenta de origen, firma `Ed25519`, contrato destino y correspondencia estricta entre la función Soroban firmada y la operación autorizada.
  - **Protección de credenciales de Check-in (PIN/QR):** cifradas en reposo con `AES-256-GCM` y reveladas únicamente al creador autenticado (mediante token `SHA-256` emitido al crear o desafío firmado con la wallet contratante); nunca expuestas por parámetros de consulta públicos ni en acuerdos de demostración (`isDemo = true`).

---

## 3. Contratos y hashes completos en Stellar Testnet

### 3.1 Acuerdos ejecutados mediante el SDK oficial `@trustless-work/escrow-js`

Participantes de prueba (2 sesiones independientes):
- **Sesión A (Contratante):** `GBZCLBLOHODYRGPEEHKRZ2IZENB4CJURCW7GBVLGQ7IYGWPDI36J4XJL`
- **Sesión B (Prestador / Fotógrafo):** `GBNVAHRPBMLTIJHJQHV6PX5PAEKK4U36QXLZ53JOAZFZ6ZXG3BFYNJBK`
- **Destinatario oficial comisión protocolo Trustless Work (`0.3%`):** `GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF`

#### A) Acuerdo 100% completado y liquidado — `encuentro-escenico-gam-a1f8de`
- **Engagement ID:** `TRAMA-MXV9PBV4-7ABA`
- **Contrato Soroban V2:** `CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ`
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ
- **Stellar Expert:** https://stellar.expert/explorer/testnet/contract/CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ
- **Saldo final en contrato:** `0.0000000 USDC` (`1.00 USDC` liquidado; neto recibido por prestador `0.9870000 USDC`).

| # | Ledger | Operación | Monto | Hash completo de transacción (`tx_hash`) |
|---|--------|-----------|-------|------------------------------------------|
| 1 | `6342505` | `deploy_escrow` (Factory V2) | — | `888189d6ea6eec65cefaad182fb89034c99b8ef305eeb84badb5b514b367ad93` |
| 2 | `6342506` | `fund_escrow` | `1.00 USDC` | `881ab8040ee11f80d69f00fe1e17bfc177b11d14afb78c7c6c2745ce2d5343c8` |
| 3 | `6342507` | `milestone_checkin` (Hito 1 · QR) | — | `d611b3482f9425c070b3aef1644f276f40fcb30f0547ae9039e680cd0b119e68` |
| 4 | `6342508` | `milestone_approve_and_release` (Hito 1 · **1 firma**) | `0.40 USDC` | `f278b5b00677dafdaaac18ac8c1f0b53d21384899f3048ec869652213438ba28` |
| 5 | `6342509` | `milestone_evidence` (Hito 2 · `SHA-256`) | — | `07c7efc854858894fb7fca6304e7e71eabf0fa7a2ad8950b3cdbc05d4e2dbc53` |
| 6 | `6342510` | `milestone_approve` (Hito 2) | — | `57fd891e9723f9a18894996fe361cdda7490ace5c80c3981646e40dc92c62038` |
| 7 | `6342511` | `milestone_release` (Hito 2) | `0.60 USDC` | `b62ed85943ba9fe8492016b15affd71b6e7ba738f43fc908a9b1de509845905d` |

#### B) Acuerdo con fondos activos en custodia — `feria-diseno-barrio-italia-1a0314`
- **Engagement ID:** `TRAMA-MXV9Q3PT-08ED`
- **Contrato Soroban V2:** `CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB`
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB
- **Stellar Expert:** https://stellar.expert/explorer/testnet/contract/CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB
- **Saldo activo en custodia (Soroban RPC):** `0.6500000 USDC` (`0.35 USDC` liberados en Hito 1).

| # | Ledger | Operación | Monto | Hash completo de transacción (`tx_hash`) |
|---|--------|-----------|-------|------------------------------------------|
| 1 | `6342512` | `deploy_escrow` (Factory V2) | — | `9188d4b7d41d2a3dfeef52f8376f0c2ef93807a3ac3bd4d0bd5d91f3733bcad3` |
| 2 | `6342513` | `fund_escrow` | `1.00 USDC` | `9d08cae513c05798984a854e412d77d14249693fc129b3b7f797f3ef641dd180` |
| 3 | `6342514` | `milestone_checkin` (Hito 1 · PIN) | — | `1f4aa1b03ce781561875bad9d957bec49e2bab6ab241ec71e48aa5140a2b3658` |
| 4 | `6342515` | `milestone_approve_and_release` (Hito 1 · **1 firma**) | `0.35 USDC` | `0e07ffde717ba3fea8564036e2a90aba583bd50eb9c2b8edf8119c4d0aa66686` |
| 5 | `6342516` | `milestone_evidence` (Hito 2 · `SHA-256`) | — | `0042782d1785f58dbe1974b194f4a1aac1c5e7d13d8060c3fcc6624365f6c793` |

#### C) Acuerdo interactivo ejecutado en vivo sobre la URL pública (`https://trama-stellar.vercel.app`) — `concierto-sinfonico-teatro-o-74ef6d`
- **URL pública del acuerdo:** https://trama-stellar.vercel.app/acuerdos/concierto-sinfonico-teatro-o-74ef6d
- **Engagement ID:** `TRAMA-MXVBQYJ8-8104`
- **Sesión A (Contratante):** `GAOJ2VXJO44GVVHIBCU53WZDWHKLI2CJD4XFUNEK32RMCKJK45XXAZHK`
- **Sesión B (Prestador / Fotógrafo):** `GAYIEQEXBUYIRGL4WWAKIBPCKR3JWZVCXPZZWLKOVKMHL34VGOYEA2G3`
- **Contrato Soroban V2:** `CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ`
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ
- **Stellar Expert:** https://stellar.expert/explorer/testnet/contract/CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ
- **Persistencia y liquidación:** persistido en `trama-stellar-db` (Neon PostgreSQL en Vercel), saldo final en contrato `0.0000000 USDC` (`1.00 USDC` liquidado en **6 transacciones** utilizando aprobación y liberación en **1 sola firma** en ambos hitos).

| # | Ledger | Operación | Monto | Hash completo de transacción (`tx_hash`) |
|---|--------|-----------|-------|------------------------------------------|
| 1 | `6343192` | `deploy_escrow` (Factory V2) | — | `7fb7ecaba4ca853bfd5702c7ef37861ab9c4520da0f5ce752aa83ca22675b5e9` |
| 2 | `6343193` | `fund_escrow` | `1.00 USDC` | `5d34004cda6816430394d4e310a050ba99e0644c8c176a2f2a90632d671ee711` |
| 3 | `6343194` | `milestone_checkin` (Hito 1 · PIN) | — | `3864d815498e28106f6ed0b2c944be0f18b0bb3a131037543c16c9752595bb60` |
| 4 | `6343195` | `milestone_approve_and_release` (Hito 1 · **1 firma**) | `0.40 USDC` | `ba2ef148e280aa913f0e4e84a108a8fda71729f0f8302b76283327483e811d98` |
| 5 | `6343196` | `milestone_evidence` (Hito 2 · `SHA-256`) | — | `f1e58e918f9a098aaa5ebbfdf1cf30f8b3dfa798d6b537794da86dc2aa79ee67` |
| 6 | `6343197` | `milestone_approve_and_release` (Hito 2 · **1 firma**) | `0.60 USDC` | `321cbfba89aaf92577877a91bdcf86462edd8c3bc1df24ee87399c35cc2a13bb` |

#### D) Acuerdo oficial utilizado en el video demostrativo (`https://youtu.be/DtUXC-0QxhE`) — `encuentro-cultural-parque-fo-a65801`
- **Video oficial (subtítulos en inglés):** https://youtu.be/DtUXC-0QxhE
- **URL pública del acuerdo:** https://trama-stellar.vercel.app/acuerdos/encuentro-cultural-parque-fo-a65801
- **Título y escenario:** *Cobertura Fotográfica Oficial — Encuentro Cultural Parque Forestal* (`Productora Horizonte Cultural` → `Diego Morales · Fotógrafo de Eventos`)
- **Engagement ID:** `TRAMA-MXVCLDLC-7BC2`
- **Sesión A (Contratante):** `GD22Y6GJ3LEJWE7K2W6MZA5YKMNT7XIMIW23D3TOWYAQOZNG6LQOYC55`
- **Sesión B (Prestador / Fotógrafo):** `GAVERFIPMIRUPU4EE3UFFX2GOV3XCCGBNVLTNR3UBCJ2DJK36PNKYIME`
- **Destinatario oficial comisión protocolo Trustless Work (`0.3%`):** `GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF`
- **Contrato Soroban V2 (Beta Testnet):** `CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY`
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY
- **Stellar Expert:** https://stellar.expert/explorer/testnet/contract/CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY
- **Compromisos `SHA-256` anclados on-chain (cero PII):**
  - Acuerdo: `sha256:8c4a613ce0d7e2430ff4a1a922e0f1b721247e425ce080572c48ab2a978915ea`
  - Hito 1 (Check-in presencial con PIN): `sha256:1589375e2a40b43d11101208fed5f1bc9d4b4759da2f45901c913fc5cc460a49`
  - Hito 2 (Entrega de 120 fotografías editadas): `sha256:14ee5548781965727449c2c7418bdf2e023864cc49c6d1ff132b2e97a02d1262`
- **Estado verificado en Horizon Testnet, Soroban RPC e indexador BackOffice (`scope: mine`):** `status = released`, saldo final en contrato `0.0000000 USDC` (`1.00 USDC` liquidado en **6 transacciones** con aprobación y liberación en **1 sola firma** en ambos hitos; neto recibido por el fotógrafo `0.9870000 USDC`).

| # | Ledger | Operación | Firmante | Monto | Hash completo de transacción (`tx_hash`) |
|---|--------|-----------|----------|-------|------------------------------------------|
| 1 | `6343478` | `deploy_escrow` (Factory V2) | `GD22Y6...OYC55` | — | `f4e1f7d2240d17fcb03449fdb5092aca04188eba187e38bdcac89ca5d7eaf12d` |
| 2 | `6343479` | `fund_escrow` | `GD22Y6...OYC55` | `1.00 USDC` | `c108767419d3f6db46e962ade72577169acc2c4cbdfe7f545951322a37982850` |
| 3 | `6343481` | `milestone_checkin` (Hito 1 · PIN) | `GAVERF...KYIME` | — | `44bda4b7020fd59e18a38aa984821d997a9ecdc6aedb7b97650a07ce44e55758` |
| 4 | `6343483` | `milestone_approve_and_release` (Hito 1 · **1 firma**) | `GD22Y6...OYC55` | `0.40 USDC` | `8d142c81ad69b11231eac8a05b3f2f46f713876952f553b7d7026566d18a6ab5` |
| 5 | `6343485` | `milestone_evidence` (Hito 2 · `SHA-256`) | `GAVERF...KYIME` | — | `b3b81d35388bd6e85b3ff8f0d3406baee22f04ae056c096af25289cb703db95c` |
| 6 | `6343487` | `milestone_approve_and_release` (Hito 2 · **1 firma**) | `GD22Y6...OYC55` | `0.60 USDC` | `f17a55036b8334a564d886892ba6821fcc862e6665bd3d1419a9e09b0a3a9468` |

---

### 3.2 Acuerdos previos conservados (Soroban RPC directo — Fase 02)

#### A) `festival-fauna-otono-8762e0` (`TRAMA-MXTHGV2V-0C58` · Completado)
- **Contrato Soroban V2:** `CCEEWKRUPWNHEN6XNFFB7LC7NIVVHI6MKCG5DPDWIRLKD2ZRD6TJ6Z3G`
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CCEEWKRUPWNHEN6XNFFB7LC7NIVVHI6MKCG5DPDWIRLKD2ZRD6TJ6Z3G
- **Transacciones (9):**
  - `6320927` (`deploy_escrow`): `4dfd1032a8ae50366faaaeeca9117facc6530c10789d52f188458a98b117f573`
  - `6320928` (`initialize_escrow` `1.00 USDC`): `49099b583e71b2ba0e568fed173b51c649f8eaabbe84c0f502df1c11fb09aab8`
  - `6320929` (`fund_escrow` `1.00 USDC`): `f471256b504e2cc03b51676779c2e27418f41bcae2ac3cb9b2d4ead5d9076a73`
  - `6320930` (`milestone_checkin`): `7d81e2153836a88596aeb83857c76349175c4cc663c9fbeaa2a6e36a9aa8f1e9`
  - `6320931` (`milestone_approve` Hito 1): `77c5ea1623c56a06bfcc5a2407a51ace74fe716f23055a3079756731e3672344`
  - `6320932` (`milestone_release` Hito 1 `0.40 USDC`): `65febe9c50b14a6b7b9a8179f61795ba889f41150928b64cd9621922f877db8d`
  - `6320933` (`milestone_evidence` Hito 2): `d3b3c16abee7cedb71ee5cb51991e662c6c57a6f517caf99dc10012fea072e96`
  - `6320934` (`milestone_approve` Hito 2): `7c206f02b37267751fb1953f593e603defe412dc07c8ef63c465700fff949fba`
  - `6320935` (`milestone_release` Hito 2 `0.60 USDC`): `014838c7189f8fd7e2480bddfac50661aa42f6dc9c20ffe7817c52bccba8cd72`

#### B) `ciclo-acustico-matucana-61f458` (`TRAMA-MXTHHV2C-C528` · Custodia parcial `0.65 USDC`)
- **Contrato Soroban V2:** `CCPM7QD37PQLMQBECTCAJQBLKOLDPJEEYWZGS33Y2GE7EVVANNXGQ2EC`
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CCPM7QD37PQLMQBECTCAJQBLKOLDPJEEYWZGS33Y2GE7EVVANNXGQ2EC
- **Transacciones (7):**
  - `6320936` (`deploy_escrow`): `fef30c5b6cfbec1d6f1a16d58a2d3d194e3c78dd56d356ab4077b5e69a989aaf`
  - `6320937` (`initialize_escrow` `1.00 USDC`): `68ac6132e90af1929a00d08e07a01e1f0beb6aa4c72bfa4925976aa6db7b2af3`
  - `6320938` (`fund_escrow` `1.00 USDC`): `d704709eab1cffbff7a6803dbafabd334cbd95f098bc1357a24d4557a4d5c01b`
  - `6320939` (`milestone_checkin`): `9f9c4637dd387cc34a0fc255912c258b54918666dce722ca4a827c143f6dcd0c`
  - `6320940` (`milestone_approve` Hito 1): `c16d05dc713a403573122e199032e92a23a91286a3a4cea59b455d1dad989049`
  - `6320941` (`milestone_release` Hito 1 `0.35 USDC`): `101cb12d67e67c6bf0bfdfc741c0372b295f75dfcfd8b06fe658313d97d0b27c`
  - `6320942` (`milestone_evidence` Hito 2): `b40f0e12ffea4f9ea55df7e16f4179bb2e44d19bc02c83244b7d08f3c9f07414`

---

## 4. Evidencia sanitizada de asociación en Trustless Work BackOffice

El archivo [`./backoffice-scope-mine.json`](./backoffice-scope-mine.json) contiene la respuesta verificada y sanitizada (sin claves ni cabeceras privadas) de `GET https://beta.api.trustlesswork.com/escrows?scope=mine`, confirmando que los **4 contratos** desplegados por la ruta principal (`CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY`, `CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ`, `CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB` y `CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ`) aparecen asociados directamente a **TRAMA** en el BackOffice oficial de Trustless Work.

---

## 5. Integraciones complementarias operativas

- **Reflector (`SEP-40` — `FxRatePort`):** consulta en tiempo real de solo lectura contra el oráculo FX Pulse (`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`) para mostrar la equivalencia informativa entre `USDC` y pesos chilenos (`CLP`) sin alterar nunca los montos pactados en el acuerdo.
- **Stellar Wallets Kit v2 (`WalletAuthPort`):** conexión y firma del lado cliente compatible con Freighter, Albedo, xBull, LOBSTR, Rabet y Hana, acompañada de un asistente de preparación Testnet en 1 clic (activación Friendbot, apertura de trustline `USDC` y conversión DEX de prueba).

---

## 6. Resultados de pruebas automatizadas

| Verificación | Comando | Resultado |
|--------------|---------|-----------|
| Chequeo estricto de tipos TypeScript | `pnpm typecheck` | **0 errores** (`tsc --noEmit`) |
| Suite unitaria e integración PostgreSQL | `pnpm test` | **6 suites aprobadas · 21/21 tests en verde** (compromisos `SHA-256`, cifrado PIN `AES-256-GCM`, conversión `% ↔ bps`, firewall XDR, bloqueo anti-duplicados ante lag del indexador, límites de tasa `HTTP 429`, bloqueo anti-fuerza bruta de PIN, desafío firmado de organizador y protección de solo lectura en modo Demo) |
| Compilación productiva Next.js 15 | `pnpm build` | **Compilación exitosa** |
| E2E en vivo SDK oficial + BackOffice | `pnpm verify:sdk-testnet` | **Aprobado en Stellar Testnet** |
| Auditoría E2E pública de 2 sesiones (Vercel + Neon Postgres) | `pnpm verify:public-url` | **9/9 controles aprobados sobre `https://trama-stellar.vercel.app`** (cabeceras HTTP, cero exposición de secretos, Reflector `SEP-40`, inmutabilidad de Demo A, ciclo completo interactivo de 2 sesiones en `trama-stellar-db`, asociación en BackOffice `scope: "mine"` = 3 contratos y límite `HTTP 429` con `Retry-After`) |

---

## 7. Limitaciones de la versión Testnet (`v0.2.0-testnet`)

1. **Red exclusiva de pruebas:** opera únicamente sobre **Stellar Testnet** con `USDC` de prueba sin valor monetario real.
2. **Parámetro de comisión de plataforma no comercial:** `TRAMA_PLATFORM_FEE_PERCENT` (`1%` = `100 bps` por defecto, configurable desde `0%`) es un parámetro técnico de prueba para verificar el reparto multi-destinatario del contrato oficial y no representa una tarifa comercial definitiva.
3. **Retención de eventos en Soroban RPC (~7 días):** mitigada mediante persistencia inmediata de recibos y compromisos en PostgreSQL (`escrow_transactions` y `evidence_records`).
4. **Codificación de caracteres en visores externos XDR:** el indexador externo de `viewer.trustlesswork.com` muestra secuencias hexadecimales (`\xc3\xa1`) cuando un string on-chain incluye tildes UTF-8; a partir de `v0.2.0-testnet` TRAMA normaliza las etiquetas enviadas a Soroban a ASCII limpio mientras conserva la redacción completa en español con tildes en su capa de aplicación.
5. **Funcionalidades pospuestas por diseño modular:** rampas fiduciarias locales (`RampPort`), Smart Accounts con passkeys (`C...`), arbitraje multisig avanzado y marketplace abierto permanecen desacoplados para fases posteriores.
