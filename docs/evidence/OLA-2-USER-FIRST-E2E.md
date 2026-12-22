# Ola 2 — Evidencias User First: Passkeys, Smart Accounts, Relayer y Trustless Work V2

**Fecha:** 22 de diciembre de 2026 · **Red:** Stellar Testnet · **Rama:** `feature/full-orbit` (local, sin push)
**Script reproducible:** [`scripts/verify-ola2-user-first-e2e.mjs`](../../scripts/verify-ola2-user-first-e2e.mjs)

> [!IMPORTANT]
> **Qué se probó y qué no.** El E2E ejecuta el **código real del producto** (rutas `/api/*`, `AgreementService`, firewall XDR, Relayer, registro de Smart Accounts, contrato oficial Trustless Work Multi-Release V2) contra un servidor Next.js aislado (`trama_full_orbit`, llaves Testnet nuevas, API key de Trustless Work de Stellar Chile deshabilitada).
> Las aserciones WebAuthn las produce un **autenticador virtual P-256 conforme a W3C** (origin `http://localhost:3100`, rpId `localhost`, flags UP|UV|BE|BS). **No es un diálogo biométrico en un dispositivo físico.** La validación con Face ID / huella / Windows Hello en el dominio desplegado queda pendiente de una persona (ver §6).

## 1. Componentes implementados en Ola 2

| Componente | Archivo |
|---|---|
| `PasskeySmartAccountAdapter` (`smart-account-kit@0.11.1` exacto, OZ v0.8.0 `c514d35e…`, verificador `CC7EKIHQ…`) | `src/adapters/wallet/passkey-smart-account-adapter.ts` |
| `CompositeWalletAuthAdapter` (Passkey primario + Stellar Wallets Kit secundario) | `src/adapters/wallet/composite-wallet-auth-adapter.ts` |
| Relayer: OZ Relayer Channels (primario, requiere `OZ_RELAYER_API_KEY`) + pool de 4 canales Testnet (respaldo) con firewall | `src/adapters/stellar/oz-relayer-service.ts`, `src/app/api/relayer/route.ts` |
| Registro auxiliar de Smart Accounts verificado contra Soroban RPC/Horizon + fallback Mercury | `src/adapters/stellar/smart-account-registry.ts`, `src/app/api/smart-accounts/*` |
| SEC-01 para C-address: desafío WebAuthn P-256 de dominio separado (`TRAMA-OFFCHAIN-AUTH-V1`) verificado contra firmantes **vivos on-chain** | `agreement-service.ts` (`acceptAgreement`, `revealOrganizerCheckinCredentialsWithChallenge`) |
| Disputas, resolución y retiro de fondos restantes vía contrato oficial TW V2 | `trustless-work-v2-adapter.ts`, `/tx/prepare` |
| Modal de acceso User First, panel de seguridad (respaldo, revocación, retiro USDC sin XLM), resumen financiero previo a firmar | `wallet-provider.tsx`, `agreement-workspace.tsx` |

## 2. Matriz de interoperabilidad (flujo del fotógrafo completo, contrato oficial TW V2)

Todas las operaciones de Smart Accounts se firmaron con autorizaciones Soroban reales de la cuenta (no solo login) y se patrocinaron vía `/api/relayer`. Smart Accounts terminaron con **0 XLM**.

| # | Escenario | Origen | Escrow TW V2 | Fondeo | Check-in | Liberación H1 | Evidencia H2 | Cierre H2 | Estado final |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Passkey → Passkey | Propuesta de la fotógrafa | `CCNIN25NITQFBP6ASGPN5HTZRQI5IUNT26MIMEE53XLPMLN2BKPMN7RV` | `5fdf46e27100486dc4db5898d69bb513d930423d8f61df0c37912a76c60abe97` | `9afc6cc56426d3503eeb6e2263050168c6f75f4db3a1e339b885e081daf0643d` | `1e1a34fd880c32379ab5968f8a751b5907a6fd8277b3894634072e86e9c4ea0d` | `343db5ce81f39e8e10dfd4024cff63bb912f20ed02ebd4f317cd504f4b45dccd` | Aprobar `979a66de9a84d2d0a1d01ba3102529d2c14a764ad322d03c2f94823c2d3ab6ec` + Liberar `27d8e88fea5a49636d5454afa6df3a8613c7b93494ee4dc40d9cbaa03228495b` | `completed`, saldo escrow 0 |
| 2 | Wallet G → Passkey | Contratante | `CDXENSKUKD4ILIBXUNPMIG2DV6ZJR4ABRFNIC6DDDFJRCMZ2SAU6BJ7Q` | `0e972936eba9219c13a55bba98342bf44847410ae919ba69305b142d9598280d` | `a0a59293624bcccd253163583ddf714ad6e807e8abf8131086b67661ff630977` | `f23364141877e7b05cc597c7e9ca363082825d84a88ec1f0ad21b9b80afb9de7` | `e2ca7baa51610cd907e8986edf1476536c701756f4d1499bb58eb5dc30bb1d63` | 1 firma `c87da15ed7f5d9c0cdebfa98efa9e4ffcadaebd063e75b9bb4953a97157be8f7` | `completed`, saldo escrow 0 |
| 3 | Passkey → Wallet G | Propuesta de la fotógrafa | `CC4AKTXDXIKBLHK4I6CH4DMIGETGCIWOWUIMQQMTS63W4LZ4JSYIBXXA` | `6811fd951519265ee72214057a496b9f34e8b7e2833b0021adc75ec3545d3df4` | `f1cdf78c35e3aa8840ce9dbb15ee39cc683a6db18c6889ae7152971e9eaa1fb2` | `b3f0a00003eff45b6d4034526d36d573228d8cad9598595f1c4560e503143c22` | `2fa88dcf74249933412f51cd6ce9b86586173d5545fd150a17cb95f49d7ec1ef` | Disputa (Passkey) `5b8f59db4f4c4687df67d43cc2a9d3c66d09dd15d6c1f58fc31fa5da580ae939` + Resolución mixta C+G `d5903111e99cfe6d0c4c8d4eb8c34616f56a4bb6f61bdce23a3c3f2c40ee3614` | `dispute_resolved`, saldo escrow 0 |
| 4 | Wallet G → Wallet G | Contratante | `CCEFRJIHVD6HUXXCF6XCHQXCEKYEHAJQ5MD6HWNOME4EP7J5PQOGGYTI` | `234237d4bb3afd9f625b69325ba9865af4c10b6093d040a7bf694c6be55fd190` | `75d851e7d6a14b487887dfae799683f1d1a4def2cefe2226f2b9bd22c765be90` | `735b35fa3d362ae99820f8cc22f7c0b3067b7bd88a764e369461e2b27464a795` | `730f9d2cb652b0b498e44cb0c8ef26009fa92774ba7bb5c84a893a1226368a71` | Aprobar `01644e29bb8ce3f88cee3443778452c98fa72a359b8b5364db44b5145bd767ca` + Liberar `7b02d75dccc2bd01d64fe6df18a633da02ea1c067ca39ba3c28f156143a7c3ab` | `completed`, saldo escrow 0 |

Cuentas: `C_client` `CBQYW742HROGK6KSZ4EQCYIBZ3OQEH2T6RYBVOUKQD4OLLIZJQ4SLNW6` (creación `7f2c3c4e7a09b12888e59e1fa1916f5e9897382e52bebc5757b1ae811e45278c`), `C_provider` `CDD7IZTV4KKZ4NPBP4HZACQPCMVNLASS2WH3M6DNMJQWVOYF557OMT6V` (creación `35b77e5709d293c3df9a9ea98b7c6b17b8e3fcb403d95d63e10b41721ff79fee`), `G_client` `GC3LDG7IMXBX5S5ED4SQDBGPD6O5JM3UMCWLV2IN6K6CHFVK455LT63L`, `G_provider` `GCOCLLZXMJ35NDTFAVZQZDZKG6KGYH3ZNJG45TXF5XR2SXDPPHUOFYBU`.

**Nota sobre el escenario 4:** se ejecutó por la vía de contrato oficial + Soroban RPC directo, porque la API key de Trustless Work existente pertenece a Stellar Chile y se deshabilitó deliberadamente. La vía API REST para G↔G sigue cubierta por la prueba de integración y por la evidencia de `v0.2.0-testnet`; requiere una API key propia de Full Orbit para revalidarse.

## 3. Pruebas negativas y de seguridad sobre la API real

| Prueba | Resultado |
|---|---|
| Aceptación sin prueba criptográfica (C-address) | `401 ACCEPTANCE_WEBAUTHN_SIGNATURE_REQUIRED` ✅ |
| Prueba Passkey válida pero de una llave que **no** es firmante on-chain de la cuenta | `403 WEBAUTHN_SIGNER_NOT_AUTHORIZED_ONCHAIN` ✅ |
| Relayer sin `func` | `400 INVALID_PARAMS` ✅ |
| Relayer con invocación sin autorización firmada del usuario | `403 RELAYER_AUTH_REQUIRED` ✅ |
| Asociar en el registro una credencial secundaria que no está on-chain | `403 SECONDARY_CREDENTIAL_NOT_ONCHAIN` ✅ |
| Intruso intenta preparar una liberación | `403 UNAUTHORIZED_RELEASE_SIGNER` ✅ |
| `prepareToken` adulterado (SEC-02) | `403 INVALID_PREPARE_TOKEN_SIGNATURE` ✅ |
| Firewall del Relayer (unit): `sourceAccount`, firma vacía, `from` ≠ firmante en USDC, funciones fuera de la lista blanca, actor distinto | 7/7 ✅ (`tests/unit/relayer-firewall.test.ts`) |

## 4. Recuperación multidispositivo (sin intervención custodial de TRAMA)

| Paso | Evidencia |
|---|---|
| Dispositivo 2 con almacenamiento vacío y Passkey sincronizada → conecta vía `/api/smart-accounts/indexer` (verificación de nacimiento contra RPC) | OK |
| Alta de Passkey de respaldo como regla independiente (`Rule 1`, 1-de-1) patrocinada por el Relayer (firewall de auto-administración) | `400f941fe5c65e58f78cf632008cdecbc2ceebe90f4821b219b37eba910db2df` |
| Registro auxiliar resuelve la credencial de respaldo (`derived_address: false`) | count = 1 |
| Dispositivo 3 (solo Passkey de respaldo, `fresh: true`) retira USDC sin XLM | `bb4b3d26d21d9cb3acd1621845218c4cf46fa1b3862045806d3717c39f405dd3` |
| Revocación on-chain de la regla de respaldo | `09c0a896ff5ebfbf74374488338dd45a9b60b88500de59112f9ef639752c35ce` |
| Tras revocar: el registro deja de asociar la credencial (count = 0) y la credencial revocada **no puede firmar** | ✅ |

El registro PostgreSQL es solo un puntero: cada respuesta se re-verifica contra Soroban RPC (firmantes vivos) y la transacción inmutable de nacimiento; una credencial revocada se purga.

## 5. Hallazgos nuevos de Ola 2

1. **`withdraw_remaining_funds` rechazado por el contrato en un escrow activo sin disputa** (`HostError: Error(Contract, #5)`). El contrato oficial impone una precondición: el árbitro **no** puede retirar unilateralmente fondos de un acuerdo vigente sin disputa. Es una propiedad de seguridad favorable; la devolución segura queda condicionada a disputa/resolución. Pendiente: confirmar con la documentación de Trustless Work el significado exacto del código `#5`.
2. **Costos reales de red en Testnet muy superiores a lo supuesto.** Medido en Horizon (`fee_charged`): creación de Smart Account ≈ 13,3 XLM; `fund_escrow` ≈ 42,3 XLM; check-in ≈ 28,6 XLM; liberación H1 ≈ 13,8 XLM; liberación H2 ≈ 0,005 XLM. Los topes previos (0,50 XLM FeeBump; 1,5 XLM relayer) habrían bloqueado a los usuarios. Se reemplazaron por topes configurables (`TRAMA_FEE_BUMP_MAX_FEE_STROOPS`, `TRAMA_RELAYER_MAX_*_FEE_STROOPS`, por defecto 60 XLM en Testnet). **Antes de Mainnet** hay que medir costos reales y validar la economía de OZ Relayer Channels.
3. **Tope de operaciones patrocinadas por acuerdo** subido de 15 a 40 confirmadas: un flujo de 2 hitos con disputa usa ~8–10 operaciones; con reintentos legítimos 15 era estrecho.
4. **Compatibilidad de bundling:** el `index` de `smart-account-kit` importa el módulo MetaMask de Stellar Wallets Kit, cuya dependencia rompe el build; se neutralizó con un alias en `next.config.ts` (TRAMA no usa ese módulo).

## 6. Pendiente de validación humana (no simulable por el agente)

- Crear/usar Passkey real con Face ID, huella o Windows Hello en `https://trama-full-orbit.vercel.app` (requiere el despliegue independiente).
- Passkey sincronizada entre dos dispositivos físicos reales (iCloud / Google Password Manager).
- Prueba sin asistencia con Danilo y personas sin conocimientos de Web3.
