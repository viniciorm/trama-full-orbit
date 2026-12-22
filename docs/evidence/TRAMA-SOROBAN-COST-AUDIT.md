# TRAMA Full Orbit — Auditoría Económica, Modelo de Costos y Optimización Soroban

**Fecha de corte y medición en vivo:** 22 de diciembre de 2026 (`Protocolo 30` en Stellar Testnet y Stellar Mainnet)  
**Alcance metodológico:** Auditoría forense de metadatos XDR (`TransactionEnvelope`, `TransactionResult`, `TransactionMetaV4`) sobre transacciones ejecutadas en Stellar Testnet, simulaciones de solo lectura (`simulateTransaction`) sin escritura en Stellar Mainnet, modelado canónico `rs-soroban-env v30.0.1` y endurecimiento económico implementado en **Ola 2.5**.

---

## 1. Resumen Ejecutivo y Clasificación Metodológica de Datos

> [!IMPORTANT]
> **Conclusión verificada:** La arquitectura **User First** de TRAMA (*Passkeys WebAuthn + OpenZeppelin Smart Accounts v0.8.0 + Patrocinio vía Relayer + Trustless Work Multi-Release V2*) presenta una **viabilidad económica favorable bajo las condiciones actuales modeladas de Stellar Mainnet**, sin sacrificar trazabilidad on-chain ni custodia no-custodial. Los `98.12 XLM` medidos en cuatro operaciones de Stellar Testnet durante la Ola 2 fueron cobros netos reales post-reembolso en Testnet (`0 stroops` de discrepancia), pero **`99.99%` de ese monto (`98.113 XLM`) provino de una saturación temporal del almacenamiento exclusivo de Testnet (`7.13 GB > 7.00 GB`)** que activó el multiplicador anti-spam de **`5,000x`** (`2,465,742 stroops/KB`), frente a la tasa piso actual de **`1 stroop/KB`** medida en **Stellar Mainnet** (`1.65 GB / 3.00 GB`).

### 1.1 Distinción estricta entre mediciones, modelos, simulaciones y supuestos pendientes

Para mantener rigor técnico y transparencia pública, este documento distingue explícitamente siete categorías de cifras:

| Categoría | Naturaleza del dato | Dónde se aplica en este informe |
| :--- | :--- | :--- |
| **1. Costos Testnet medidos (Tarifas efectivas)** | Cobros netos reales post-reembolso extraídos de `TransactionResult.feeCharged` y conciliados al stroop contra saldos reales en Horizon Testnet. | Secciones 2, 3 y 4 (`38+` txs ejecutadas en Stellar Testnet). |
| **2. Simulaciones de solo lectura en Mainnet** | `simulateTransaction` y `getLedgerEntries` ejecutados sin firma ni escritura contra `https://mainnet.sorobanrpc.com`. | Sección 6.1 (`ConfigSettingEntry` en vivo, ledger `66,131,540`) y Sección 6.2 (`USDC SAC` Mainnet). |
| **3. Costos Mainnet modelados** | Aplicación exacta de la ecuación de tarifas y rentas de `rs-soroban-env v30.0.1` sobre los bytes, instrucciones CPU y entradas reales medidas en Testnet, escalando nuevas entradas persistentes al `min_persistent_ttl = 2,073,600` ledgers (~`120 días`) de Mainnet. | Columnas *Mainnet Hoy (`R=1`)*, *Crecimiento Moderado (`R=2,800`)*, *Techo (`R=10,000`)* y Sección 6.3 (TTL/restauración). **No corresponden a transacciones ejecutadas en Mainnet.** |
| **4. Tarifas declaradas vs. efectivas** | Diferenciación entre `declaredMaxFee` (techo firmado), cobro inicial pre-ejecución del validador, reembolso post-ejecución y `fee_charged` neto efectivo. | Secciones 2.1 y 4.1–4.3. |
| **5. Estimaciones futuras de crecimiento y estrés** | Escenarios proyectados (*Esperado*, *Conservador* y *Adverso*) ante crecimiento del estado activo Soroban y variaciones del precio `XLM/USD`. **El escenario Esperado no constituye una garantía permanente.** | Sección 8 (horizontes de 1, 3, 6 y 12 meses). |
| **6. Costos de infraestructura** | Costos operativos estimados de cómputo web, base de datos PostgreSQL y operación de nodos/canales Relayer (separados del gas Stellar). | Secciones 7 y 8.2–8.4. |
| **7. Condiciones comerciales pendientes** | Parámetros sujetos a definición futura o acuerdos con terceros: **TRAMA aún no fija una comisión comercial definitiva** (`TRAMA_PLATFORM_FEE_PERCENT` es un parámetro técnico configurable de prueba `0..99%`), y **las tarifas comerciales B2B/Sandbox de Koywe están pendientes de confirmación oficial** (desacopladas detrás de `RampPort`). | Sección 8.4 y Sección 12. |

---

## 2. Validación Forense de los Costos Medidos en Stellar Testnet

Se decodificaron los sobres XDR completos de las transacciones ejecutadas en Stellar Testnet durante la Ola 2, verificando cobros iniciales, reembolsos y cargos netos efectivos.

### 2.1 Reconciliación de las 4 operaciones que inicialmente sumaron `98.12 XLM` en Testnet

| Métrica XDR / Contable | 1. Creación Smart Account | 2. Fondeo Escrow (`C→C` nuevo) | 3. Check-in Hito 1 (`C_provider` 1ra firma) | 4. Liberación Hito 1 (`approve_and_release`) | **Total 4 Ops** |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hash Testnet (`tx_hash`)** | `7f2c3c4e...1e45278c` | `5fdf46e2...6c60abe97` | `9afc6cc5...1daf0643d` | `1e1a34fd...86e9c4ea0d` | — |
| **Ledger Testnet** | `6383690` | `6383706` | `6383708` | `6383709` | — |
| **Tamaño XDR del sobre** | `1,636 B` | `5,868 B` | `2,040 B` | `2,368 B` | `11,912 B` |
| **Fee máximo declarado (`Tx.fee`)** | `153,257,198 stp` (`15.3257 XLM`) | `487,055,619 stp` (`48.7056 XLM`) | `329,499,027 stp` (`32.9499 XLM`) | `158,977,209 stp` (`15.8977 XLM`) | `112.8789 XLM` |
| **Cobro inicial del validador (pre-apply)** | `153,157,298 stp` (`15.3157 XLM`) | `486,955,719 stp` (`48.6956 XLM`) | `329,399,127 stp` (`32.9399 XLM`) | `158,877,309 stp` (`15.8877 XLM`) | `112.8389 XLM` |
| **Reembolso efectivo post-ejecución** | **`19,979,561 stp` (`1.9980 XLM`)** | **`63,517,091 stp` (`6.3517 XLM`)** | **`42,967,309 stp` (`4.2967 XLM`)** | **`20,724,838 stp` (`2.0725 XLM`)** | **`14.7189 XLM`** |
| **Costo neto efectivo medido en Testnet** | **`133,177,737 stp` (`13.3178 XLM`)** | **`423,438,628 stp` (`42.3439 XLM`)** | **`286,431,818 stp` (`28.6432 XLM`)** | **`138,152,471 stp` (`13.8152 XLM`)** | **`98.1201 XLM`** |
| ├─ **1) Fee de inclusión efectivo** | `100 stp` (`0.0000100 XLM`) | `100 stp` (`0.0000100 XLM`) | `100 stp` (`0.0000100 XLM`) | `100 stp` (`0.0000100 XLM`) | `0.00004 XLM` |
| ├─ **2) Resource fee NO reembolsable** | `12,585 stp` (`0.0012585 XLM`) | `21,693 stp` (`0.0021693 XLM`) | `10,364 stp` (`0.0010364 XLM`) | `19,159 stp` (`0.0019159 XLM`) | `0.00638 XLM` |
| ├─ **3) Eventos + valor de retorno** | `1,417 stp` (`0.0001417 XLM`) | `1,182 stp` (`0.0001182 XLM`) | `840 stp` (`0.0000840 XLM`) | `3,448 stp` (`0.0003448 XLM`) | `0.00069 XLM` |
| └─ **4) Renta de almacenamiento (`rentFee`)** | `133,163,635 stp` (`13.3164 XLM`) | `423,415,653 stp` (`42.3416 XLM`) | `286,420,514 stp` (`28.6421 XLM`) | `138,129,764 stp` (`13.8130 XLM`) | **`98.1130 XLM` (`99.993%`)** |
| **CPU real consumida** | `2,908,569` insn | `7,038,637` insn | `6,203,171` insn | `7,225,625` insn | `23.38M` insn |
| **Entradas leídas / escritas (reales)** | `9` leídas / `5` escritas | `15` leídas / `4` escritas | `10` leídas / `2` escritas | `17` leídas / `6` escritas | — |
| **Costo Mainnet modelado (`R=1`, TTL 120d)** | **`0.0022230 XLM`** (≈ \$0.00025) | **`0.0030560 XLM`** (≈ \$0.00035) | **`0.0015680 XLM`** (≈ \$0.00018) | **`0.0026020 XLM`** (≈ \$0.00029) | **`0.009449 XLM`** (≈ **\$0.00107**) |

---

## 3. Matriz Completa por Operación (Medido en Testnet vs. Modelado en Mainnet)

Se distinguen explícitamente operaciones **off-chain (`0 XLM`)**, operaciones **medidas directamente en Testnet** y variantes **modeladas** para tres regímenes de estado vivo de Stellar Mainnet (`R = 1` hoy en `1.65 GB`, `R = 2,800` en crecimiento moderado `2.20 GB`, y `R = 10,000` en el techo de `3.00 GB`).

| # | Operación TRAMA | Capa / Origen | CPU real (insn) | Bytes escritos | Bumps TTL | Testnet Medido (`7.13 GB`) | **Mainnet Modelado Hoy (`1.65 GB`, `R=1`)** | Mainnet Modelado `2.20 GB` (`R=2,800`) | Mainnet Modelado Techo `3.00 GB` (`R=10,000`) |
| :-: | :--- | :---: | ---: | ---: | :-: | ---: | ---: | ---: | ---: |
| 1 | **Creación de Smart Account (`CreateContractV2`)** | On-chain (Medida) | `2.91M` | `1,040 B` | `5` (nuevas) | `13.3178 XLM` | **`0.002223 XLM`** | `0.46872 XLM` | `1.6687 XLM` |
| 2 | **Registro / exploración / borrador con Passkey (`autoSubmit: false`)** | **Off-chain** | `0` | `0 B` | `0` | **`0.0000 XLM`** | **`0.000000 XLM`** | **`0.00000 XLM`** | **`0.0000 XLM`** |
| 3 | **Alta de Passkey de respaldo (`ContextRule 1`)** | On-chain (Medida) | `6.50M` | `1,040 B` | `4` | `10.3348 XLM` | **`0.002312 XLM`** | `0.37551 XLM` | `1.3355 XLM` |
| 4a | **Creación de escrow — Legacy 2 txs (`deploy + init`)** | On-chain (Medida) | `3.03M` | `2,272 B` | `4` | `31.3790 XLM` | `0.003367 XLM` | `0.37657 XLM` | `1.3366 XLM` |
| 4b | **Creación de escrow — Factory oficial TW V2 (1 tx atómica)** | On-chain (Medida) | `3.77M` | `2,096 B` | `2` | `0.1494 XLM` *(pre)* / `~26.5 XLM` *(surge)* | **`0.003200 XLM`** | **`0.18980 XLM`** | **`0.6698 XLM`** |
| 5 | **Aceptación de acuerdo (`SEC-01` SEP-10 o WebAuthn P-256)** | **Off-chain** | `0` | `0 B` | `0` | **`0.0000 XLM`** | **`0.000000 XLM`** | **`0.00000 XLM`** | **`0.0000 XLM`** |
| 6a | **Fondeo (`fund_escrow` `C...` nuevo / 1er uso SAC)** | On-chain (Medida) | `7.04M` | `628 B` | `5` | `42.3439 XLM` | **`0.003056 XLM`** | `0.31872 XLM` | `1.1307 XLM` |
| 6b | **Fondeo (`fund_escrow` `C...` recurrente / warm)** | On-chain (Medida) | `6.98M` | `512 B` | `3` | `14.7545 XLM` | **`0.002794 XLM`** | `0.28269 XLM` | `1.0027 XLM` |
| 6c | **Fondeo (`fund_escrow` wallet clásica `G...`)** | On-chain (Medida) | `1.48M` | `448 B` | `2` | `14.7509 XLM` | **`0.002172 XLM`** | `0.18877 XLM` | `0.6688 XLM` |
| 7a | **Check-in Hito 1 (`C...` nuevo / 1ra firma `__check_auth`)** | On-chain (Medida) | `6.20M` | `2,056 B` | `3` | `28.6432 XLM` | **`0.001568 XLM`** | `0.13063 XLM` | `0.4626 XLM` |
| 7b | **Check-in Hito 1 (`C...` recurrente / warm)** | On-chain (Medida) | `6.20M` | `2,068 B` | `1` | `1.0537 XLM` | **`0.001301 XLM`** | `0.09460 XLM` | `0.3346 XLM` |
| 7c | **Check-in Hito 1 (wallet clásica `G...`)** | On-chain (Medida) | `1.18M` | `2,056 B` | `0` | `1.0501 XLM` | **`0.000629 XLM`** | `0.00063 XLM` | `0.0006 XLM` |
| 8 | **Anclaje de evidencia Hito 2 (`s256:<base64url>`, `C...` / `G...`)** | On-chain (Medida) | `6.21M` / `1.19M` | `2,140 B` | `1` / `0` | `1.1642 XLM` | **`0.001312` / `0.000640 XLM`** | `0.09461` / `0.00064 XLM` | `0.3346` / `0.0006 XLM` |
| 9 | **Solo aprobación (`approve_milestone` `C...` / `G...`)** | On-chain (Medida) | `6.11M` / `1.09M` | `2,220 B` | `1` / `0` | `0.5565 XLM` | **`0.001197` / `0.000527 XLM`** | `0.09450` / `0.00053 XLM` | `0.3345` / `0.0005 XLM` |
| 10 | **Solo liberación (`release_funds` `C...` / `G...` warm)** | On-chain (Medida) | `6.89M` / `2.10M` | `2,900 B` | `1` / `0` | `0.0052` / `0.0017 XLM` | **`0.002285` / `0.001684 XLM`** | `0.09559` / `0.00168 XLM` | `0.3356` / `0.0017 XLM` |
| 11a | **Aprobación + liberación 1 firma (`1er cobro SAC C_provider`)** | On-chain (Medida) | `7.23M` | `2,776 B` | `2` | `13.8152 XLM` | **`0.002602 XLM`** | `0.18920 XLM` | `0.6692 XLM` |
| 11b | **Aprobación + liberación 1 firma (`C...` / `G...` warm)** | On-chain (Medida) | `7.10M` / `2.24M` | `2,720 B` | `1` / `0` | `0.6093 XLM` | **`0.002421` / `0.001680 XLM`** | `0.09572` / `0.00168 XLM` | `0.3357` / `0.0017 XLM` |
| 12 | **Apertura de disputa (`dispute_milestone` `C...`)** | On-chain (Medida) | `6.11M` | `2,216 B` | `1` | `0.3356 XLM` | **`0.001223 XLM`** | `0.09452 XLM` | `0.3345 XLM` |
| 13 | **Resolución arbitral mixta `C+G` (`resolve_dispute`)** | On-chain (Medida) | `2.07M` | `2,940 B` | `0` | `0.0021 XLM` | **`0.002112 XLM`** | `0.00211 XLM` | `0.0021 XLM` |
| 14 | **Retiro de fondos restantes (`withdraw_remaining_funds`)** | On-chain (Modelada) | `~2.07M` | `~2,940 B` | `0–1` | `~0.0021–0.55 XLM` | **`~0.002112 XLM`** | `~0.00211 XLM` | `~0.0021 XLM` |
| 15 | **Retiro `USDC` sin `XLM` (`egress_voucher`, `C...` → `G...`)** | On-chain (Medida) | `5.19M` | `412 B` | `3` | `28.6374 XLM` | **`0.001604 XLM`** | `0.13067 XLM` | `0.4627 XLM` |
| 16 | **Recuperación (storage vacío / revocación `Rule 1`)** | Off / On (Medida) | `0` / `5.95M` | `0` / `292 B` | `0` / `1` | `0` / `0.0045 XLM` | **`0` / `0.001486 XLM`** | `0` / `0.09479 XLM` | `0` / `0.3348 XLM` |

---

## 4. Verificación Contable de Reembolsos y `FeeBumpTransaction`

1. **Conciliación exacta en Horizon (`0 stroops` de discrepancia):** En Soroban (`Protocolo 30`), el validador retiene al inicio del ledger `effectiveInclusionFee + sorobanData.resourceFee` (que incluye el `+15%` de margen de simulación sobre recursos reembolsables) y **reembolsa automáticamente al cierre del mismo ledger** la porción reembolsable no utilizada. `TransactionResult.feeCharged` (`horizon.fee_charged`) refleja siempre el costo neto definitivo post-reembolso. La conciliación de las 8 cuentas patrocinadoras/pagadoras en Testnet arrojó **`0 stroops` de diferencia** frente al saldo real en cadena.
2. **Prevención de doble conteo y sobre-reserva en `FeeBumpTransaction` (`a7709a38...ddfab7`):** En un `FeeBumpTransaction`, `innerTx.fee` es sustituido por el sobre externo (`innerAccount` paga `0 stroops`; solo `outerSponsorAccount` paga `outer.fee_charged`). En `@stellar/stellar-sdk` v17, `TransactionBuilder.buildFeeBumpTransaction(sponsor, baseFee, innerTx, passphrase)` interpreta `baseFee` como **puja de inclusión por operación** y calcula internamente `outerMaxFee = baseFee * (innerOps + 1) + innerResourceFee`. La implementación de **Ola 2.5** (`buildOptimalFeeBumpTransaction` en `src/adapters/stellar/soroban-economics-guard.ts`) pasa únicamente la puja dinámica de inclusión por operación (`~1,000 stroops`), reduciendo el saldo requerido en vuelo de `120 XLM` a **`~0.0024 XLM`** en condiciones normales de Mainnet.

---

## 5. Costos por Ciclo Completo y Número de Hitos (`Ola 2` vs. `Ola 2.5`)

Ambos hitos del acuerdo permanecen **100% anclados on-chain** en el contrato oficial Trustless Work Multi-Release V2, utilizando compromisos compactos `s256:<43-char-base64url>` (`48 bytes`, RFC 4648 §5 sin relleno `=`, compatibles hacia atrás con `sha256:<64-hex>`).

| Configuración del Acuerdo (`Passkey C ↔ Passkey C`) | Txs (`Ola 2` → **`Ola 2.5`**) | **Mainnet Modelado Hoy (`R=1`) Nuevos** | **Mainnet Modelado Hoy (`R=1`) Recurrentes** | Mainnet `2.20 GB` (`R=2,800`) Nuevos / Rec. | Mainnet Techo (`R=10,000`) Nuevos / Rec. |
| :--- | :-: | ---: | ---: | ---: | ---: |
| **Visitante que crea Passkey / borrador sin fondear** | `1–2` → **`0`** | **`0.0000 XLM`** (`-100%`) | **`0.0000 XLM`** | **`0.000 XLM`** (`-100%`) | **`0.000 XLM`** (`-100%`) |
| **1 Hito** (Check-in o Entrega única) | `8` → **`6`** (`4` rec.) | **`0.0149 XLM`** (\$0.0017) | **`0.0097 XLM`** (\$0.0011) | `1.766` / `0.663 XLM` | `6.270` / `2.343 XLM` |
| **2 Hitos** (Fotografía estándar: Check-in + Entrega) | `10` → **`8`** (`6` rec.) | **`0.0186 XLM`** (\$0.0021) | **`0.0135 XLM`** (\$0.0015) | `1.956` / `0.853 XLM` | `6.940` / `3.013 XLM` |
| **3 Hitos** (Software / Audiovisual) | `13` → **`10`** (`8` rec.) | **`0.0223 XLM`** (\$0.0025) | **`0.0172 XLM`** (\$0.0019) | `2.146` / `1.044 XLM` | `7.610` / `3.683 XLM` |
| **5 Hitos** (Proyecto por etapas) | `19` → **`14`** (`12` rec.) | **`0.0298 XLM`** (\$0.0034) | **`0.0247 XLM`** (\$0.0028) | `2.527` / `1.424 XLM` | `8.951` / `5.024 XLM` |
| **2 Hitos + Disputa + Resolución arbitral + 2 Reintentos** | `12` → **`11`** (`9` rec.) | **`0.0227 XLM`** (\$0.0026) | **`0.0176 XLM`** (\$0.0020) | `1.960` / `0.857 XLM` | `6.944` / `3.017 XLM` |

---

## 6. Comparación Testnet vs. Mainnet y Costos de Ciclo de Vida de Larga Duración (TTL y Restauración)

### 6.1 Parámetros de red leídos en vivo (`ConfigSettingEntry`, Protocolo 30)

| Parámetro | Stellar Testnet (Ledger `6,385,089`) | Stellar Mainnet (Ledger `66,131,540`) | Impacto |
| :--- | ---: | ---: | :--- |
| Precios unitarios CPU / Lecturas / Escrituras / Eventos | Idénticos (`3 stp / 10k insn`) | Idénticos (`3 stp / 10k insn`) | Sin diferencia de cómputo |
| `min_persistent_ttl` (nuevas entradas persistentes) | `120,960` ledgers (~`7 días`) | **`2,073,600` ledgers (~`120 días`)** | Incluido íntegramente en el modelo Mainnet |
| `max_entry_ttl` | `3,110,400` ledgers (~`180 días`) | `3,110,400` ledgers (~`180 días`) | Horizonte máximo por extensión TTL |
| `sorobanStateTargetSizeBytes` | `7.0000 GB` | `3.0000 GB` | Umbral antes del factor `5,000x` |
| **`avgLiveSorobanStateBytes` (ocupación real)** | **`7.1273 GB` (`101.8%`)** | **`1.6484 GB` (`54.9%`)** | Testnet en penalización `5,000x`; Mainnet bajo umbral del piso (`1.89 GB`) |
| **Tasa efectiva de renta (`writeRentRate1Kb`)** | **`2,465,742 stroops/KB`** | **`1 stroop/KB`** | `2,465,742x` por byte-ledger |

### 6.2 Simulaciones de solo lectura en Stellar Mainnet

Sobre `https://mainnet.sorobanrpc.com` (sin firmar ni enviar transacciones):
- `USDC_SAC.balance` (`CCW67TSZ...SJMI75`): `150,263` CPU insn → `minResourceFee = 6,269 stroops` (**`0.0006269 XLM`**).
- `USDC_SAC.transfer(0)` dry-run: `183,987` CPU insn → `minResourceFee = 7,445 stroops` (**`0.0007445 XLM`**).

### 6.3 Modelado de Extensión TTL (`ExtendFootprintTTLOp`) y Restauración (`RestoreFootprintOp`) en Acuerdos y Cuentas de Larga Duración

En Stellar Soroban (`CAP-0046-12` State Archival), las entradas `Persistent` e `Instance` nacen en Mainnet con **`120 días` (`2,073,600` ledgers)** pagados y pueden extenderse hasta **`180 días` (`3,110,400` ledgers)** en cualquier momento. Si una cuenta o un acuerdo de larga duración supera su TTL sin actividad, sus entradas pasan al **Hot Archive / BucketList Archive** (nunca se pierden fondos ni llaves) y se restauran mediante `RestoreFootprintOp`, que cobra lecturas/escrituras de disco más nuevos `min_persistent_ttl = 2,073,600` ledgers (~`120 días`):

| Operación de Mantenimiento de Larga Duración (Modelada Mainnet) | Entradas / Tamaño | **Mainnet Hoy (`R=1`)** | Mainnet `2.20 GB` (`R=2,800`) | Mainnet Techo (`R=10,000`) | Cuándo ocurre y cómo la cubre `Pool C` |
| :--- | :---: | ---: | ---: | ---: | :--- |
| **Extensión preventiva +120 días de Smart Account activa (`ExtendFootprintTTLOp`)** | `3–5` entradas (`~1.04 KB`) | **`0.00051 XLM`** (<\`\$0.0001\`) | `0.349 XLM` (\$0.04–\$0.09) | `1.245 XLM` (\$0.14–\$0.62) | Automática durante `__check_auth` si el usuario opera al menos 1 vez cada 90–120 días. |
| **Extensión preventiva +120 días de Escrow TW V2 de largo plazo (`>4 meses`)** | `2` entradas (`~2.10 KB`) | **`0.00044 XLM`** (<\`\$0.0001\`) | `0.703 XLM` (\$0.08–\$0.18) | `2.510 XLM` (\$0.28–\$1.25) | Solo en contratos cuya ejecución supere 120 días sin hitos intermedios. |
| **Restauración desde archivo (`RestoreFootprintOp`) de Smart Account inactiva `>120–180 días`** | `3` entradas (`~1.04 KB` + `120d` TTL) | **`0.00142 XLM`** (\$0.0002) | `0.351 XLM` (\$0.04–\$0.09) | `1.247 XLM` (\$0.14–\$0.62) | SDK detecta `restorePreamble` en `simulateTransaction` antes de firmar; no requiere nueva Passkey. |
| **Restauración desde archivo (`RestoreFootprintOp`) de Escrow TW V2 + Balance SAC `USDC` tras `>120 días` sin actividad** | `3` entradas (`~2.35 KB` + `120d` TTL) | **`0.00158 XLM`** (\$0.0002) | `0.789 XLM` (\$0.09–\$0.20) | `2.815 XLM` (\$0.32–\$1.41) | Cubierta por el margen `ttlRestoreMargin` incluido explícitamente en `computeConservativePoolCReserveStroops` (`Pool C`). |

---

## 7. Proyecciones Económicas Multi-Escenario (Mainnet Modelado)

> [!WARNING]
> **Advertencia de gobernanza económica:** El escenario **Esperado** refleja la ocupación actual de Stellar Mainnet (`1.65 GB / 3.00 GB`, `R=1`) y **no debe interpretarse como una garantía permanente**. Toda planificación comercial futura debe monitorear `avgLiveSorobanStateBytes` en tiempo real (implementado en `GET /api/diagnostics/economics`) y contemplar los escenarios **Conservador** y **Adverso**.

### 7.1 Supuestos de los tres escenarios (`Passkey C ↔ Passkey C`, 2 hitos optimizado Ola 2.5)

- **Esperado:** `R = 1` + `25%` margen (`0.0185 XLM`/acuerdo ponderado con `50%` nuevos / `50%` recurrentes, `5%` disputas), `XLM = \$0.12 USD`.
- **Conservador:** Estado vivo Mainnet crece a `2.05 GB` (`R ≈ 1,450 stroops/KB` → `0.729 XLM`/acuerdo, `50%` nuevos, `8%` disputas), `XLM = \$0.25 USD`.
- **Adverso (Estrés):** Estado vivo Mainnet sube a `2.50 GB` (`R = 5,500 stroops/KB` → `3.275 XLM`/acuerdo, `80%` nuevos, `12%` disputas, `25%` reintentos), `XLM = \$0.50 USD`.

### 7.2 Costo de red Stellar vs. Infraestructura (`100` a `10,000` acuerdos/mes; horizontes `1, 3, 6, 12` meses)

| Escenario | Acuerdos / mes | Gas Stellar Unitario | Gas Stellar / 1 mes | Infra Relayer + Cloud / 1 mes | **Total Tech / 1 mes** | **3 meses** | **6 meses** | **12 meses** | bps mín. solo Gas (`@100 USDC`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Esperado** | `100` | `0.0185 XLM` (\$0.0022) | \$0.22 | \$25.00 | **\$25.22** | \$75.67 | \$151.33 | \$302.66 | `0.02 bps` |
| **Esperado** | `1,000` | `0.0185 XLM` (\$0.0022) | **\$2.22** | \$100.00 | **\$102.22** | \$306.66 | \$613.32 | \$1,226.64 | `0.02 bps` |
| **Esperado** | `5,000` | `0.0185 XLM` (\$0.0022) | \$11.10 | \$160.00 | **\$171.10** | \$513.30 | \$1,026.60 | \$2,053.20 | `0.02 bps` |
| **Esperado** | `10,000` | `0.0185 XLM` (\$0.0022) | **\$22.20** | \$245.00 | **\$267.20** | \$801.60 | \$1,603.20 | **\$3,206.40** | `0.02 bps` |
| **Conservador** | `100` | `0.7290 XLM` (\$0.1823) | \$18.23 | \$90.00 | **\$108.23** | \$324.68 | \$649.35 | \$1,298.70 | `18.23 bps` |
| **Conservador** | `1,000` | `0.7290 XLM` (\$0.1823) | **\$182.25** | \$140.00 | **\$322.25** | \$966.75 | \$1,933.50 | \$3,867.00 | `18.23 bps` |
| **Conservador** | `5,000` | `0.7290 XLM` (\$0.1823) | \$911.25 | \$215.00 | **\$1,126.25** | \$3,378.75 | \$6,757.50 | \$13,515.00 | `18.23 bps` |
| **Conservador** | `10,000` | `0.7290 XLM` (\$0.1823) | **\$1,822.50** | \$340.00 | **\$2,162.50** | \$6,487.50 | \$12,975.00 | **\$25,950.00** | `18.23 bps` |
| **Adverso** | `100` | `3.2748 XLM` (\$1.6374) | \$163.74 | \$125.00 | **\$288.74** | \$866.22 | \$1,732.44 | \$3,464.88 | `163.74 bps` |
| **Adverso** | `1,000` | `3.2748 XLM` (\$1.6374) | **\$1,637.40** | \$200.00 | **\$1,837.40** | \$5,512.20 | \$11,024.40 | \$22,048.80 | `163.74 bps` |
| **Adverso** | `5,000` | `3.2748 XLM` (\$1.6374) | \$8,187.00 | \$320.00 | **\$8,507.00** | \$25,521.00 | \$51,042.00 | \$102,084.00 | `163.74 bps` |
| **Adverso** | `10,000` | `3.2748 XLM` (\$1.6374) | **\$16,374.00** | \$500.00 | **\$16,874.00** | \$50,622.00 | \$101,244.00 | **\$202,488.00** | `163.74 bps` |

---

## 8. Arquitectura Económica Implementada en Ola 2.5 (`Pool A / Pool B / Pool C`)

```mermaid
flowchart LR
  Req["Solicitud Patrocinada (/api/relayer o /tx/submit)"]
  Probe["Sonda ConfigSettingEntry + getFeeStats (caché 45s)"]
  FW["Firewall XDR + Contratos Oficiales + Techos Dinámicos"]
  PoolA["Pool A · Onboarding JIT (autoSubmit:false + cuotas subred /24 y ráfaga global)"]
  PoolB["Pool B · Operaciones Ordinarias (Factory V2 1-tx + Egress Vouchers)"]
  PoolC["Pool C · Bóveda Protegida de Liquidación (Reserva previa a fund_escrow)"]

  Req --> FW
  Probe --> FW
  FW -->|"CreateContractV2 JIT / self_admin (<=3)"| PoolA
  FW -->|"deploy_1tx / fund (exige USDC >= total) / checkin / evidence"| PoolB
  FW -->|"approve_and_release (1 firma) / dispute / resolve / withdraw"| PoolC
```

### 8.1 Optimizaciones y Controles Anti-Abuso Cerrados en Ola 2.5

1. **Lazy Deploy Seguro (`autoSubmit: false`) sin Dependencia Circular:**
   - El registro con Passkey, exploración, creación de borradores y envío de propuestas consumen **`0` transacciones on-chain y `0 XLM`**.
   - `inspectTestnetAccount(C...)` consulta `USDC_SAC.balance(C...)` incluso antes de que la Smart Account esté desplegada, eliminando cualquier dependencia circular entre creación de cuenta, recepción de `USDC` (Testnet o futura rampa) y verificación de saldo.
   - `C_provider` se despliega JIT al aceptar el acuerdo (`acceptAgreement`, previniendo *front-running* de credenciales antes del fondeo), y `C_client` se despliega JIT en `prepareFundingTransaction` **únicamente después** de confirmar saldo `USDC >= totalAmountUsdc` y reserva activa en `Pool C`.
   - En `SEC-01`, una vez desplegada la Smart Account on-chain, **solo los firmantes vivos en `ContextRuleData` / `SignerData` de Soroban RPC son válidos** (jamás un payload diferido).
2. **Factory Oficial Trustless Work V2 en 1 Transacción Atómica:**
   - Invocación directa verificada de `CCDDHX3DIEMW7LPXYSJ5QDNCRDGH7POPWT5FTKJY65KUMT5IYJUKNG4W.tw_new_multi_release_escrow` (WASM oficial verificado on-chain, `2 txs → 1 tx`, cero contratos huérfanos, compatible con `G...`, `C...` y Trustless Work Viewer).
3. **Aprobación y Liberación en 1 Firma (`approve_and_release_milestones`) con Claridad Financiera:**
   - Acción primaria unificada en 1 firma cuando `approver === release_signer`, conservando la aprobación en dos pasos como opción explícita y advirtiendo claramente en el resumen previo a firmar que se está autorizando una **transferencia inmediata de fondos**.
4. **Compromisos Compactos `base64url` (`s256:`) con Ambos Hitos 100% Anclados On-Chain:**
   - Codificación `s256:<43-char-base64url>` (`48 bytes` frente a `71 bytes` de `sha256:<64-hex>`), verificable criptográficamente en tiempo constante y 100% retrocompatible con acuerdos previos `sha256:<hex>`. No se omiten anclajes on-chain de ningún hito.
5. **Lecturas Directas `getLedgerEntries` (`11 → 2` llamadas RPC, `0` simulaciones WASM):**
   - `readLiveSmartAccountWebAuthnSignersWithState` lee `NextId` / `NextSignerId` desde `ContractInstance` y recupera en lote `ContextRuleData` + `SignerData` en 2 lecturas directas de ledger, manteniendo PostgreSQL estrictamente como registro auxiliar.
6. **Garantía *Never-Strand-Funded-Escrow* (`Pool C`) y Mitigación `V1..V5`:**
   - **V1 (Sybil / bots distribuidos):** Lazy Deploy `0 XLM` en registro + cuotas por subred `/24` IPv4 / `/48` IPv6 + detector global de ráfagas (`10 min`) + circuit breaker adaptativo de 4 niveles (`OK / YELLOW / ORANGE / RED`).
   - **V2 (Drenaje por invocaciones arbitrarias):** Firewall exige `isKnownTramaEscrow === true`, bloquea transferencias de `< 0.01 USDC`, acota `self_admin` patrocinado y exige `egress_vouchers` ganados al recibir una liquidación real de TRAMA.
   - **V3 (Despliegue de escrows sin fondos):** Verificación obligatoria de `USDC` en `G...` y `C...` antes de desplegar el contrato de custodia.
   - **V4 (`FeeBump` inflado):** `buildOptimalFeeBumpTransaction` rechaza pujas internas infladas (`> 0.05 XLM/op`) y calcula el sobre externo con puja dinámica `getFeeStats()`.
   - **V5 (Bloqueo por cuota `429` o agotamiento de presupuesto):** Failover automático ante `HTTP 429` / `FEE_LIMIT_EXCEEDED` de OpenZeppelin Channels con reconciliación on-chain previa y reserva contable concurrente (`pg_advisory_xact_lock`) en `Pool C` sobre un canal patrocinador aislado antes de `fund_escrow`.

---

## 9. Separación de Capas Comerciales y Estado de Proveedores Externos

- **Comisión de protocolo Trustless Work:** `0.30%` (`30 bps`) descontada automáticamente por el contrato oficial al liberar fondos.
- **Parámetro de plataforma TRAMA:** Configurable por entorno (`TRAMA_PLATFORM_FEE_PERCENT`, ej. `1%` o `0%` en pruebas); **no se establece todavía una comisión comercial definitiva**.
- **Rampa fiduciaria Koywe (`RampPort`):** Mantenida estrictamente desacoplada detrás de `RampPort` (`src/adapters/ramp/koywe-ramp-adapter.ts`). Las tarifas comerciales definitivas, límites B2B/Sandbox y soporte operativo para cuentas `C...` o `G...` permanecen **pendientes de confirmación comercial y técnica con Koywe** y nunca se subsidian desde la tesorería de gas de TRAMA.
