# TRAMA — Dossier de Evidencias Verificables en Stellar Testnet (`v0.3.6-full-orbit`)

Este directorio consolida las evidencias técnicas on-chain, auditorías forenses de costos Soroban, matrices de interoperabilidad `G↔C`, cierres de seguridad y recibos verificables de **TRAMA Full Orbit (`v0.3.6-full-orbit`, conservando `v0.3.5-full-orbit` y `v0.3.4-full-orbit` como puntos de rollback)**, manteniendo una **separación estricta e inalterada** respecto del archivo histórico de la entrega **Baseline Stellar Chile (`v0.2.0-testnet`)**.

- **Aplicación pública Full Orbit (`v0.3.6-full-orbit`):** https://trama-full-orbit.vercel.app/
- **Repositorio independiente Full Orbit:** https://github.com/viniciorm/trama-full-orbit ([`CHANGELOG.md`](../../CHANGELOG.md))
- **Baseline histórico preservado sin modificaciones (`v0.2.0-testnet`):** https://github.com/viniciorm/trama-stellar (`2fd3b0c36858a22abc80e44d21d60acb4938aeec`) · https://trama-stellar.vercel.app/
- **Red operativa única:** Stellar Testnet (`Test SDF Network ; September 2015`, RPC `https://soroban-testnet.stellar.org`, `USDC` de prueba sin valor monetario real, SAC `SEP-41`: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`)

---

## Parte A — Evidencias Verificadas del Delta *Stellar Hacks: Full Orbit* (`v0.3.0`–`v0.3.6` · `0%` Comisión TRAMA)

Todas las evidencias de esta sección fueron generadas exclusivamente sobre la infraestructura aislada de **Full Orbit** (`trama-full-orbit-db`, `TRAMA_PLATFORM_FEE_PERCENT="0"`, Factory oficial Trustless Work Multi-Release V2 `CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W`).

### A.1 Recorrido Público E2E con Arbitraje 50/50 y 7 Recibos (28-Dic-2026 · Agente de IA en Navegador Público)

> **Clasificación transparente de prueba:** Ejecutado de punta a punta sobre `https://trama-full-orbit.vercel.app/` mediante un **agente de IA operando el navegador público** (no corresponde a una sesión de participante humano externo). Verificado independientemente contra Soroban Testnet RPC, Horizon (`/effects`) y Neon PostgreSQL.

- **URL pública del acuerdo y Certificado Digital (`PDF / JSON`):** https://trama-full-orbit.vercel.app/acuerdos/santiago-stage-summit-4ac1f43260a14e5a
- **Engagement ID:** `TRAMA-MY7V47UI-DEEE` (`Event Photography` · Demo Guiada aislada de 3 roles · `2.50 USDC`)
- **Contrato Soroban TW Multi-Release V2:** `CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE` (`WASM e0cfb835862c4bef48e4f308b08d2a4b2fcd163a4ceb6c6e692b9afa604a65bf`)
- **Trustless Work Viewer:** https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE
- **Stellar Expert:** https://stellar.expert/explorer/testnet/contract/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE
- **Roles por sesión:** Contratante `GANGG7WCOYHKUBBYVQXFC3Z5LUSKE2JDJPINSJMQVK3RKVWADMGVDNGZ` · Prestador `GBZIA7JXVIO77HEDXCOW6GOF5QH65KVUWUKBVUYLZ76SILNZ23PW5WCG` · Árbitro (`dispute_resolver`) `GBFS3QHEDR6I5Z5OELOI53SWIUGYUK45ZV5RZ6GQFRIP2W6V6AGNP5BD` · Fee `0.3%` TW `GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF`.
- **Compromisos `SHA-256` compactos on-chain (cero PII):**
  - Acuerdo: `s256:fNfUeoxM2oEtOlw--aOVsQS8xhtjYvG8PRQuJLchwlc`
  - Hito 1 (Check-in PIN): `s256:i-lWsthSAYs9ejC5Caw7vZKBWpxZSoplWWQRzBMKoV8`
  - Hito 2 (Entrega `SHA-256`): `s256:AU6yj5QzX5LCfx5y1SAClbCzULTjg_MJ-BJOysZY710`
- **Reconciliación financiera final verificada en Horizon (`/effects`):**
  - Prestador neto total recibido: **`1.7447500 USDC`** (`0.9970000` en Hito 1 + `0.7477500` en Hito 2)
  - Contratante reembolso neto recibido: **`0.7477500 USDC`** (`50%` de Hito 2)
  - Comisión oficial protocolo Trustless Work (`0.3%`): **`0.0075000 USDC`** (`0.0030000` + `0.0045000`)
  - Comisión TRAMA (`0%`): **`0.0000000 USDC`**
  - Saldo final en contrato SAC `USDC`: **`0.0000000 USDC`** · Reserva `Pool C`: **`settled`** · Fee total de red (7 TXs): **`617,637 stroops` (`0.0617637 XLM`)**.

| # | Ledger | Operación | Firmante | Monto `USDC` | `fee_charged` | Hash completo de transacción (`tx_hash`) |
| :- | :- | :--- | :--- | :-: | :-: | :--- |
| 1 | `6494820` | `deploy_escrow` (Factory V2) | `GDDWJH...R5BY` | — | `350,215` | `525448b0e58a01787fae098c0f9bbbed5526398352a29add5abb58b160000384` |
| 2 | `6494822` | `fund_escrow` | `GANGG7...DNGZ` | `2.50` | `188,303` | `74450915ce865723f6492e4dc4010e51eddc7adf376cd88e7e15d0fe2a671427` |
| 3 | `6494827` | `milestone_checkin` (H1 PIN) | `GBZIA7...5WCG` | — | `14,229` | `761ea30deba916b5346aea0eea193ec4babfab265ddfdeaf82a943ff44db7e56` |
| 4 | `6494832` | `milestone_approve_and_release` (H1 · 1 firma) | `GANGG7...DNGZ` | `1.00` (`0.997` neto) | `21,356` | `ad22210583b5fd0167e9835066efccc011b875c377a400bf95456c60acdc7b7d` |
| 5 | `6494837` | `milestone_evidence` (H2 `SHA-256`) | `GBZIA7...5WCG` | — | `14,271` | `4e81f5b32f1ce9325ee4b6d331aca1c52c9075f0aaaa0879c3366fa470c81721` |
| 6 | `6494842` | `milestone_dispute` (H2) | `GANGG7...DNGZ` | — | `10,470` | `fd617d58f5da9418b1b7901957ed6fec6b956a836727d0a41bc0c8843c1f7da1` |
| 7 | `6494846` | `dispute_resolve` (H2 · Split `50/50`) | `GBFS3Q...P5BD` | `1.50` (`0.74775` c/u) | `18,793` | `952bc80d456131880cf414c12844de5d094ac5cd28f2b80d02c89d23b86b3405` |

---

### A.2 Dossier Técnico y Contratos Adicionales del Delta Full Orbit (`v0.3.0-full-orbit`)

1. **[`ola4a-zero-fee-reconciliation.json`](./ola4a-zero-fee-reconciliation.json) — Fotógrafo Passkey-a-Passkey (`C↔C`, `0%` TRAMA Fee → `0.9970000 USDC` netos):**
   - Contrato TW V2: [`CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY`](https://viewer.trustlesswork.com/testnet/v2/CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY) (Smart Accounts `CDQLLO...Q6UM6` ↔ `CAFGZE...SEZYM`, `0 XLM` en cuentas de usuario, validación con autenticador virtual `secp256r1`).
2. **[`ola3-product-testnet-e2e.json`](./ola3-product-testnet-e2e.json) — Motor Multisectorial Smart Briefs y Demo Guiada:**
   - Fotografía `C↔C`: [`CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS`](https://viewer.trustlesswork.com/testnet/v2/CBES5UTQYH6DE3LVZJXKEFDX5OERSI43MSKSMFW6ZFATUWKUBXXTS6OS)
   - Desarrollo de Software (3 hitos + prórroga bilateral): [`CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM`](https://viewer.trustlesswork.com/testnet/v2/CBEUYOZMYHEVH232VSRU4VORFUCO4NAAUPVCZJPMSFAFYGVRMQNARGWM)
   - Servicios Técnicos (3 hitos + disputa y reembolso arbitral): [`CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM`](https://viewer.trustlesswork.com/testnet/v2/CAESPXRIIEOBIJRPVA3M74ZZL4KEYJEQQY3OVEBCVCLR7UQ5YM3EZMVM)
   - Demo Guiada previa (2 roles): [`CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A`](https://viewer.trustlesswork.com/testnet/v2/CABTI4NUKJNLCRLVSXT5LBCJ7MVWCBK56BZN2JH7XTHTDDW7HNQDG22A)
3. **[`TRAMA-SOROBAN-COST-AUDIT.md`](./TRAMA-SOROBAN-COST-AUDIT.md) & [`OLA-25-ECONOMICS-BENCHMARK.md`](./OLA-25-ECONOMICS-BENCHMARK.md):** Auditoría forense XDR de tarifas y reembolsos Soroban, reducción del `~42%` con Lazy Deploy + Factory V2 + compactación `base64url`, y modelado económico para Stellar Mainnet.
4. **[`bug-fo-001-dispute-resolution-testnet.json`](./bug-fo-001-dispute-resolution-testnet.json) & [`bug-fo-002-fee-tolerance-testnet.json`](./bug-fo-002-fee-tolerance-testnet.json):** Evidencias on-chain de resolución de disputas de 3 roles en Demo Guiada y tolerancia dinámica de tarifas de 3 niveles bajo Protocolo 30 (`CAP-0062`).
5. **[`OLA-2-USER-FIRST-E2E.md`](./OLA-2-USER-FIRST-E2E.md) & [`USER-FIRST-POC-15-STEPS.md`](./USER-FIRST-POC-15-STEPS.md):** Verificación de las 4 combinaciones `G↔C`, alta de Passkey de respaldo (`ContextRule 1+`) y revocación on-chain.
6. **[`WAVE-0-PRESERVATION-AND-ELIGIBILITY.md`](./WAVE-0-PRESERVATION-AND-ELIGIBILITY.md) & [`ELIGIBILITY-VERIFICATION-OLA2.md`](./ELIGIBILITY-VERIFICATION-OLA2.md):** Evidencia de preservación e independencia de infraestructura respecto a Stellar Chile.
7. **Recorrido Manual Real Multidispositivo con Passkeys en Computador Windows y Android (`D5` · 28–29 Dic 2026):**
   - Acuerdo público liquidado (`encuentro-escenico-santiago-123ad8a2a5a0850d` · `TRAMA-MY8MZ734-5488` · `1.00 USDC` → `0.9970 USDC` netos · saldo final `0.00 USDC`): Contrato TW V2 [`CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF`](https://viewer.trustlesswork.com/testnet/v2/CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF) (`C_client`: `CA6POHFMYTBLIIS5A4GZ6UGTCMWYIAJP5XQCGD43KGOPEWBK22XZRBDT` ↔ `C_provider`: `CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ`, `7` recibos on-chain). Documentado como validación manual interna del desarrollador (video `https://youtu.be/NnNQRZPsFJM`), sin atribuir mecanismos biométricos individuales no auditados por separado ni sustituir sesiones externas pendientes.
8. **[`v035-d4-c-address-arbiter-testnet.json`](./v035-d4-c-address-arbiter-testnet.json) — Árbitro Externo con Smart Account Passkey (`C...`, Lazy Deploy + `resolve_dispute` 50/50 · `D4`) y Regresión E2E `0%` TRAMA Fee (`v0.3.5-full-orbit`):**
   - Contratos TW V2 con Árbitro Passkey `C...` (`0%` comisión TRAMA): [`CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D`](https://viewer.trustlesswork.com/testnet/v2/CAAV2ODCUYUD5WUK7SU6TGQ6FSMEWYLNOQWATHTELQ5AR74GGXQ77T6D) y [`CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE`](https://viewer.trustlesswork.com/testnet/v2/CBB3QH27FSLKFGP5CCSYZFP7RBJJEC2FTXF5WQEYGR36XUKTW7STINWE) (`3` Smart Accounts Passkey con Lazy Deploy `0 XLM` -> disputa en Hito 1 -> JIT Lazy Deploy + `resolve_dispute` 50/50 en Tx [`ce555ca2da6496513b429176434fbabf5d1e6459cb3a289de59aee8fca7c2aee`](https://stellar.expert/explorer/testnet/tx/ce555ca2da6496513b429176434fbabf5d1e6459cb3a289de59aee8fca7c2aee) y [`797018b2d30e2e950672e57b55b484bc44e87f702472dc2a4edfe9cdeeae5fe8`](https://stellar.expert/explorer/testnet/tx/797018b2d30e2e950672e57b55b484bc44e87f702472dc2a4edfe9cdeeae5fe8) -> Hito 2 liberado en 1 firma -> `0.0000000 USDC` saldo final).
   - Recorrido completo en navegador de 3 roles + resolución arbitral `50/50` con **`0%` comisión TRAMA** (`2.50 USDC` → `1.74475 USDC` prestador + `0.74775 USDC` contratante + `0.0075 USDC` protocolo TW `0.3%` → `0.00 USDC` saldo final, `7` recibos): [`CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG`](https://viewer.trustlesswork.com/testnet/v2/CD6VV4SHOCYDSK57DOHUWOOFFN5W72VOARWP6O2I4MK5EHCFM27B42YG) (TX resolución [`3c33682baf39cd6b0f0a3908d9299aff31c91c089c957cad5e6eb664c8128074`](https://stellar.expert/explorer/testnet/tx/3c33682baf39cd6b0f0a3908d9299aff31c91c089c957cad5e6eb664c8128074)).
9. **Regresión Pública de Ciclo de Vida `v0.3.4-full-orbit` (`BUG-FO-006`):**
   - Contrato TW V2 verificado en exploradores públicos: [`CCJM2IZT2GR4LPDAGLO4G7DJKU5FQVQTWKLT6XVDUKPAADISOSJ7XRQL`](https://viewer.trustlesswork.com/testnet/v2/CCJM2IZT2GR4LPDAGLO4G7DJKU5FQVQTWKLT6XVDUKPAADISOSJ7XRQL) · [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CCJM2IZT2GR4LPDAGLO4G7DJKU5FQVQTWKLT6XVDUKPAADISOSJ7XRQL).
10. **[`v036-auth-ux-testnet-withdrawals-and-reconnect.json`](./v036-auth-ux-testnet-withdrawals-and-reconnect.json) — Reducción de Fricción en Autorizaciones, Retiros Patrocinados sin XLM (Contratante y Prestador), Preflight y Reconexión Passkey sin Storage Local (`v0.3.6`, 30-Dic-2026):**
   - *Clasificación transparente:* E2E programático sobre Stellar Testnet con autenticador virtual `secp256r1` (no presentado como prueba con autenticador físico del sistema operativo).
   - Contrato TW V2 (`0%` comisión TRAMA): [`CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH`](https://viewer.trustlesswork.com/testnet/v2/CDKWUUAY47R5KPCACM7XBFSD4OZAN4VVK4B7P7RWZDKCGNKNFXUIFJYH) · Retiro sobrante Contratante (`0.50 USDC`, `0.0013003 XLM` netos): [`6ddc56fd2aea84670569ced0cd1c7a4c9818f27ea4132bc33b050cd95e26f7b2`](https://stellar.expert/explorer/testnet/tx/6ddc56fd2aea84670569ced0cd1c7a4c9818f27ea4132bc33b050cd95e26f7b2) · Retiro pago Prestador (`0.25 USDC`): [`b1b28d7da0b2441c6db7fe7027b752a5fe5d9ef596432570ef530310e03f5693`](https://stellar.expert/explorer/testnet/tx/b1b28d7da0b2441c6db7fe7027b752a5fe5d9ef596432570ef530310e03f5693) · Smoke test público en `https://trama-full-orbit.vercel.app/` (`7` recibos, `0.00 USDC` saldo final): [`CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2`](https://viewer.trustlesswork.com/testnet/v2/CAVMBXGR34422RDQ7E6BSYSOJCLR7YSWYTHF2SLOJSXCEKNIMEHCCSA2) (y medición local [`CBZU6ODPHUIK5KBSUJGAJ6NRECY6BPQA3KF7ZVYV6OQM3Q2D2N6KTK64`](https://viewer.trustlesswork.com/testnet/v2/CBZU6ODPHUIK5KBSUJGAJ6NRECY6BPQA3KF7ZVYV6OQM3Q2D2N6KTK64)).
11. **[`v036-developer-manual-transfer-2026-12-31.json`](./v036-developer-manual-transfer-2026-12-31.json) — Validación Manual del Desarrollador en Despliegue Público `v0.3.6` (`0.25 USDC` en Stellar Testnet, 31-Dic-2026):**
   - *Clasificación transparente:* Validación manual del desarrollador sobre `https://trama-full-orbit.vercel.app/`, sin atribuir mecanismos específicos de hardware, conteos individuales de firmas ni pruebas con usuarios externos no documentados.
   - Transferencia confirmada `USDC_SAC.transfer` (`0.2500000 USDC` desde `CA7BUH2ITW3P6SXRWAUBASNRAJYJNF2ZF4CHOMLEHDVAMMIOOVU7E3TQ` hacia `GCXLSIPDEFUVOXEMXXHYWAT3NXU5H5CEHWXBP74BMJ45XT7H7OEZ642D`, `sorobanCredentialsAddressV2`, `fee_charged = 13,079 stroops` / `0.0013079 XLM` patrocinados, Ledger `#6545525`, `2026-12-31T21:08:07Z`): [Horizon TX](https://horizon-testnet.stellar.org/transactions/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e) · [Stellar Expert](https://stellar.expert/explorer/testnet/tx/2c03124094e201d425fbf519be912810522e53ee40103c9df38ab40d1c23e51e).

### A.3 Estado Actual de la Suite de Calidad (`v0.3.6-full-orbit`)

| Verificación | Comando | Resultado verificado |
| :--- | :--- | :--- |
| Auditoría de higiene Git y cero secretos | `node scripts/audit-git-hygiene.mjs` | **`0` hallazgos** en todo el árbol y el historial Git completo |
| Chequeo estricto de tipos TypeScript | `pnpm typecheck` | **`0` errores** (`tsc --noEmit`) |
| Suite unitaria e integración PostgreSQL | `pnpm test` | **`22` suites aprobadas · `95/95` tests en verde (`100%` determinísticos / offline-safe)** |
| Compilación productiva Next.js 15 | `pnpm build` | **Compilación exitosa** |

---

## Parte B — Archivo Histórico Baseline *Stellar Chile* (`v0.2.0-testnet` · Conservado Sin Modificaciones)

> **Nota de integridad histórica:** Los registros originales de [`src/db/public-demo-showcase.json`](../../src/db/public-demo-showcase.json), [`./backoffice-scope-mine.json`](./backoffice-scope-mine.json) y las capturas [`./screenshots/`](./screenshots/) correspondientes al tag congelado `v0.2.0-testnet` (`2fd3b0c36858a22abc80e44d21d60acb4938aeec`, `https://trama-stellar.vercel.app/`, parámetro técnico `platformFeeBps = 100` → neto `0.987 USDC` por `1.00 USDC`) **se conservan 100% inalterados** como trazabilidad de procedencia y se identifican en la interfaz pública con la etiqueta **`Baseline Stellar Chile (v0.2.0-testnet)`**:

- **Acuerdo liquidado SDK V2 (`encuentro-escenico-gam-a1f8de` · `TRAMA-MXV9PBV4-7ABA`):** Contrato [`CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ`](https://viewer.trustlesswork.com/testnet/v2/CBMK3OVWP33LXZJ2UA6XYVNSD3TV2Z6Z5WUW4FT2WFV5MEU2ZHAL74KQ) (`1.00 USDC` liquidado, `0.00 USDC` saldo final).
- **Acuerdo en custodia parcial SDK V2 (`feria-diseno-barrio-italia-1a0314` · `TRAMA-MXV9Q3PT-08ED`):** Contrato [`CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB`](https://viewer.trustlesswork.com/testnet/v2/CAAFJQJDDHKORPQEMDGABF5AGX5VSLOPJ6TKX47YG3RXCCJ6AIRPFLUB) (`0.65 USDC` protegidos en custodia, `0.35 USDC` liberados).
- **Acuerdo interactivo público `v0.2.0-testnet` (`concierto-sinfonico-teatro-o-74ef6d`):** Contrato [`CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ`](https://viewer.trustlesswork.com/testnet/v2/CDEPLDZOEQELFIF54WJLN6KH5VRQWR7MPAJ6JALFWZKRKDU5AZGDE3NQ).
- **Acuerdo video histórico `v0.2.0-testnet` (`encuentro-cultural-parque-fo-a65801`):** Contrato [`CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY`](https://viewer.trustlesswork.com/testnet/v2/CABRFQX5WUZXEULO3XRO4NHJXDBX3O7LW3WNK5TDJPY7YIJ5J63HXNPY).
- **Acuerdos Fase 02 RPC directo (`v0.2.0-testnet`):** `CCEEWKRUPWNHEN6XNFFB7LC7NIVVHI6MKCG5DPDWIRLKD2ZRD6TJ6Z3G` y `CCPM7QD37PQLMQBECTCAJQBLKOLDPJEEYWZGS33Y2GE7EVVANNXGQ2EC`.
