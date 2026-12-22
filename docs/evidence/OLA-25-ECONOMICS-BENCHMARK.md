# TRAMA Full Orbit — Benchmark Comparativo On-Chain Ola 2 vs. Ola 2.5 (Stellar Testnet)

**Fecha de ejecución verificada en Stellar Testnet:** 22 de diciembre de 2026 (`Protocolo 30`)  
**Entorno:** Rama local aislada `feature/full-orbit` + PostgreSQL aislado `trama_full_orbit` (`0` reutilización de credenciales de Stellar Chile).

---

## 1. Matriz Comparativa Antes (Ola 2) vs. Después (Ola 2.5)

| Dimensión / Métrica | Antes (`Ola 2`) | Después (`Ola 2.5`) | Mejora Verificada |
| :--- | :--- | :--- | :---: |
| **Registro Passkey + exploración + creación de borrador/propuesta** | `1 tx` on-chain (`CreateContractV2` inmediato con `autoSubmit: true`) | **`0 txs` on-chain (`0 XLM`)** (`autoSubmit: false`, dirección `C...` determinística local) | **`-100%` txs y gas en onboarding/bots** |
| **Dependencia circular `Smart Account ↔ USDC`** | Requería contrato desplegado antes de validar preparación | **`0` dependencia circular**: `USDC_SAC.balance(C...)` acreditado y verificado (`3.00 USDC`) con cuenta aún no desplegada | **Eliminada** |
| **Provisioning de contrato Escrow TW V2** | `2 txs` secuenciales (`CreateContract` + `initialize_escrow`) | **`1 tx` atómica** vía Factory oficial TW V2 (`CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W.tw_new_multi_release_escrow`) | **`-50%` txs de deploy + `0` contratos huérfanos** |
| **Ciclo completo 2 hitos `Passkey C → Passkey C` (2 usuarios nuevos)** | `10 txs` on-chain | **`8 txs` on-chain** (`2` deploys JIT + `1` Factory + `1` fund + `1` checkin + `1` releaseM0 + `1` evidenceM1 + `1` releaseM1) | **`-20%` transacciones** |
| **Ciclo completo 2 hitos usuarios recurrentes (`C↔C` o `G↔C`)** | `8 txs` on-chain | **`6 txs` on-chain** (`1` Factory + `1` fund + `1` checkin + `1` releaseM0 + `1` evidenceM1 + `1` releaseM1) | **`-25%` transacciones** |
| **Costo neto Testnet medido del flujo Escrow 2 hitos (`C→C` / `G→C`)** | `49.63 – 144.54 XLM` *(bajo surge `7.13/7.00 GB`)* | **`0.3929 XLM` (`C→C` nuevo) / `0.1620 XLM` (`G→C` recurrente)** *(red en `7.25/9.00 GB`, `R=4,751`)* | **Coherente al `98%` con sonda `ConfigSettingEntry`** |
| **Costo modelado equivalente en Stellar Mainnet hoy (`1.65/3.00 GB`, `R=1`)** | `0.0198 XLM` (`2` nuevos) / `0.0147 XLM` (recurrentes) | **`0.0186 XLM` (≈ \$0.0021 USD)** nuevos / **`0.0135 XLM` (≈ \$0.0015 USD)** recurrentes | **`-6% a -8%` en piso; `-15% a -100%` en alta renta/visitas** |
| **Saldo requerido en vuelo para `FeeBumpTransaction` (`G...` sin XLM)** | `> 120.00 XLM` (`2 × 60 XLM` bug por operación) | **`0.00473 XLM` (`47,342 stroops` en release) / `0.05974 XLM` (`597,416 stroops` en fund)** | **Reducción `> 2,000x – 25,000x` en reserva en vuelo** |
| **Verificación `SEC-01` de firmantes Smart Account en Soroban RPC** | `11` llamadas RPC (`10x` `simulateTransaction` WASM VM) | **`2` lecturas directas `getLedgerEntries`** (`ContractInstance` → lote `ContextRuleData` + `SignerData`, **`0` simulaciones WASM**) | **`-100%` ejecuciones WASM / `-82%` llamadas RPC** |
| **Tamaño de cada compromiso `SHA-256` anclado on-chain (ambos hitos)** | `71 bytes` (`sha256:<64-hex>`) | **`48 bytes` (`s256:<43-char-base64url>`)**, ambos hitos 100% anclados y retrocompatibles con `sha256:<hex>` | **`-32.4%` bytes por hash on-chain** |
| **Failover ante `HTTP 429 / FEE_LIMIT_EXCEEDED` de OpenZeppelin Channels** | Abortaba en `4xx` sin activar respaldo | **`19 / 19` respuestas `429 FEE_LIMIT_EXCEEDED` conmutadas automáticamente** a `Pool A/B` y bóveda aislada `Pool C` | **`100%` continuidad sin doble envío** |

---

## 2. Evidencias Verificables On-Chain en Stellar Testnet (Hashes Completos)

### 2.1 Lazy Deploy (`0 XLM`) y Ausencia de Dependencia Circular
- Visitante con Passkey (`CB3PPRUNVBRNL52WC2LLPBJPTYYEEI5KSK6EJZHWENY3A2ZGHKKXKIKD`): creó cuenta y propuesta `borrador-exploratorio-sin-fo-e2a0b9fb4d905f0d` con **`0` contratos desplegados on-chain (`0 XLM`)**.
- Cliente con Passkey (`CBVN4H36MZNQQFD2OVJO2TQP4BK2RYAPNLVPTXZ5ZVJRORSTGNGZVIFE`): recibió `3.00 USDC` en `USDC SAC` y verificó `readiness.usdcBalance = "3.0000000"` mientras `isDeployedOnChain === false` (**cero dependencia circular**).

### 2.2 Escenario 1: `Passkey C → Passkey C` (Propuesta de fotógrafa + Lazy Deploy JIT + Factory 1-tx + 1-firma)
- **Acuerdo:** `fo25-1-passkey-to-passkey-pr-9bcdfc74ac3b6842`
- **Contrato Escrow TW V2:** `CB6J3QZBVQ3RX7LYYN7SLTN3TPFN3QFHAOUCSWU5FFTAJG7LOK7NCPSP`
- **Compromiso acuerdo:** `s256:aSQhcotD7PgztJi1ufU2-sLkpDROADOuD53edgwqhCU` (`48 B`)
- **Deploy + Init atómico (1 tx Factory V2):** `acaa5bd2a435a24a159f8511faffc157f241ac7032aace026efa043d4c72b7a4` (`separateInitTx = null`, `fee_charged = 951,714 stroops`)
- **Fondeo (`1.00 USDC`):** `565fd69452bbfe4b18a73b595c8a00730d91880bd39dda494bf6c849020f2306` (`fee_charged = 1,447,502 stroops`, `Pool B`)
- **Check-in Hito 1 (`checked_in`, `s256:AwHztF4orceYY20w4THTKtoLhkVfNxtXJ0LZPEUtE-w`):** `786c62fa6c3a93e04fa4f0c01d43e511741031bbd18c5846d376776360a48a2a` (`fee_charged = 963,276 stroops`, `Pool B`)
- **Aprobar + Liberar Hito 1 en 1 firma (`0.40 USDC`):** `323f44c74f96b8cd0456ead3b63b018730c32aad6794b4f7866df463974a637d` (`fee_charged = 487,913 stroops`, **`Pool C` Vault `GDHBVI27...`**)
- **Evidencia Hito 2 (`delivered`, `s256:9kW_a-yh1XiYrCjO6sX7Nshzb0yBNVAaL7Nn0bOZOSA`):** `27d438e4216f53c83c2c847155b5315fea44ac61d778fb76603b5d0a824cc128` (`fee_charged = 36,642 stroops`, `Pool B`)
- **Aprobar + Liberar Hito 2 en 1 firma (`0.60 USDC`):** `4ccb4c0d29c566f73f7dbbc47cf3da15dca513197a29fc50d01e2d46c0daed50` (`fee_charged = 41,702 stroops`, **`Pool C` Vault `GDHBVI27...`**)
- **Balance final Escrow:** `0.00 USDC` · **Balance XLM Smart Accounts:** `0 XLM` · **Reserva `Pool C`:** `settled`.

### 2.3 Escenario 2: `Wallet G (bajo XLM) → Passkey C` (`FeeBumpTransaction` óptimo + recurrente `6 txs`)
- **Acuerdo:** `fo25-2-wallet-low-xlm-to-pas-5b1915ccf048d387` · **Escrow:** `CDT44XOOLI7TMW3CEF7KLJHEBCGH6ZLBCJ3B3TQLDCEBNNBH7CPCKBZX`
- **Deploy Factory 1-tx:** `5d16df78ad69dba0fa39fe59ba7cccc638ec210b91622e232900a10e269d5c69`
- **Fondeo con `FeeBump` óptimo:** `1c888bc42e0f0e8f672a965f9c771d4d147476ab4d6461a5fdd954fe7894cdfd` (`innerMax = 596,416`, `outerMax = 597,416`, `fee_charged = 515,718 stroops`)
- **Check-in Hito 1 (`C_provider`):** `5632f43a9c6668c6dfc97ccd31b0eed1b998f8142039e128a226a7b0169493f4` (`fee_charged = 36,641 stroops`)
- **Aprobar + Liberar Hito 1 (`FeeBump` óptimo):** `195bcb22834a5c0837ba1db2689ff00d968362f0ad832ada9d12c4be3898faa4` (`innerMax = 46,342`, `outerMax = 47,342`, `fee_charged = 37,161 stroops`)
- **Evidencia Hito 2 (`C_provider`):** `7a1b053a96b784e979de5966d036d32d38101b4a362cfb4c7d48eaf22cbe30e2` (`fee_charged = 36,684 stroops`)
- **Aprobar + Liberar Hito 2 (`FeeBump` óptimo):** `2301f7e93ce6ea0e47d0eed78a80ef27555d3289a90b83d26f6c0e67592b3a2d` (`innerMax = 46,385`, `outerMax = 47,385`, `fee_charged = 37,204 stroops`)

### 2.4 Escenario 3: `Passkey C → Wallet G` (Disputa y Resolución Mixta `C+G` por Árbitro No Custodial en `Pool C`)
- **Acuerdo:** `fo25-3-passkey-to-wallet-dis-b29715a0b75c205e` · **Escrow:** `CBRPWIXBRTOH2VA3IAPYLYU22QO6KT3QK5I7TUDNDVWQOT5US3X3XPUL`
- **Deploy Factory 1-tx:** `d472204872fa89474481b3172efc9f487b0176708e0553396415cd8f14fa7172`
- **Fondeo:** `a4b62f328af49c7dec5e1f741bd2f2d187395dab1351d1fb9b45250cb5a18afc`
- **Check-in Hito 1:** `0292ca93ffcfa834329d6c70aecfbde04fec02a1d3e5d28ad09d2371331b3d81`
- **Liberar Hito 1 (1 firma):** `bd5f788b4091c3cf898ce4d061c4b9c587697a47e5d6daf69eb337015eadd3f9`
- **Evidencia Hito 2:** `ab15b2a7a8974b6ca5a05801e916da00b3c1b6300a67754b2f963ff51aa80bb4`
- **Apertura de disputa (`C_client`, `Pool C`):** `5639213eb955683686dc50dcf802875f473b17aa56731545f77f2c527404c722` (`fee_charged = 28,625 stroops`)
- **Resolución mixta `50/50` (`C_client` + `G_provider`, `Pool C`):** `b6aa10bc7b2feba98008de133761ae3f4df692a67772136b70d192d37881a55d` (`fee_charged = 20,989 stroops`)

### 2.5 Escenario 4: `Wallet G → Wallet G` (Preservación de Aprobación y Liberación Separadas en 2 Pasos)
- **Acuerdo:** `fo25-4-wallet-to-wallet-two--e1520b47cecda909` · **Escrow:** `CAERFIPNRCJN26CE23HSIA572F6FH6EFXAA5BXVSMDK5XXGWQF5CFIIZ`
- **Deploy Factory 1-tx:** `e5f85d18ff0a74786e4314336e7b2bcc888ca57c74e99dc25dc0190ca2c30d8d`
- **Fondeo:** `16093a1e80694fdd8b5de1fb2daaef2e13c81e68c0f8aef1422dbd71f6f2b989`
- **Check-in Hito 1:** `a6ae31d01802779ff984bd86456a08083b4c40522ee41d869b5ebc9c48d99045`
- **Liberar Hito 1 (1 firma):** `120e6d5160a0126a2367d4ce5d3b85424b7606af4dc4dda6fc35bc59f9e23b9c`
- **Evidencia Hito 2:** `9d8383ea5a77ea4363df0a21f6bc659918e1321c63f9ee7a304c8fe1740d7742`
- **Solo Aprobar Hito 2:** `89d308065c7e1683b6831025a2397deaf1f249dbc21013ca5b58c1902a6c14b4` (`25,522 stroops`)
- **Solo Liberar Hito 2:** `40ec5be2aba6719baae103f2e0e567723d0de28b7309d05f5c448990c2002726` (`16,701 stroops`)

### 2.6 Devolución Segura de Saldo No Liberado, `Egress Vouchers` y Recuperación Multidispositivo
- **Hallazgo contractual verificado en WASM oficial TW V2 (`withdraw_remaining_funds`):** Invocar `withdraw_remaining_funds` mientras existe un hito pendiente devuelve `HostError: Error(Contract, #5)` (la función oficial barre únicamente excedentes remanentes una vez que todos los hitos están liberados o resueltos). La devolución del `100%` de un hito no ejecutado al contratante se verificó exitosamente mediante `dispute_milestone` (`5bc0e4604d3e34932cb53df0bbf3bcfc9797575d4d46080671dd0ff43870fb75`) + `resolve_dispute` (`440801793d2d4a7bef3b7bfc3875d1ae143cbfa0dfd5edd497113d6fa0302aba`).
- **Recuperación multidispositivo + `Egress Vouchers` (`CC7COR3PD3S2EEUMN2EG4KS5LAIFZUDPAJDZA6A6A7WKS5QHOB3TWMJJ`):**
  - Reconexión con almacenamiento local vacío: **`OK`**.
  - Alta de Passkey de respaldo (`ContextRule 1`): `b8946e916553aca6fe1e7cd748145d06f30ff43e4453ff7ca798794e7c9b54db`.
  - Retiro `USDC` sin `XLM` desde dispositivo de respaldo consumiendo `1` `egress_voucher` ganado tras liquidación (`4 → 3` restantes): `c4c468228e61e22bcf625fd9766c786b0685bb01bdf628e204e3effe39b5e0ff` (mientras que cuentas sin acuerdos liquidados en TRAMA fueron bloqueadas con `HTTP 403 USDC_EGRESS_VOUCHER_REQUIRED`).
  - Revocación on-chain de `ContextRule 1`: `c4f6ede08c99a5419b6337170b05dd97147668e6c1d16a49506beaa4c53016ac` (credencial revocada bloqueada inmediatamente en firmas posteriores).
