# Integración Koywe — Investigación Técnica Completa (18 Puntos) y Arquitectura `KoyweRampAdapter`

**Fecha de verificación en vivo:** 22 de diciembre de 2026  
**Estado para Full Orbit:** Investigación de 18 puntos completada y verificada contra `https://api.koywe.com/rest` · `KoyweRampAdapter` implementado detrás de `RampPort` · Ejecución de órdenes bancarias sujeta a entrega de credenciales Sandbox de partner por parte de Koywe (sin presentar simulaciones bancarias como operativas).

---

## 1. Resultados verificados de los 18 puntos de investigación

### 1 y 2. API correspondiente a TRAMA: `Koywe Crypto API` vs. `Koywe Platform (K3)`
Se verificaron las especificaciones OpenAPI oficiales de ambos productos de Koywe:
- **Koywe Platform API (`docs.koywe.com` / K3 `api-sandbox.koywe.com`):** Orientada a cuentas virtuales B2B/tesorería corporativa. Su enumeración oficial de redes (`openapi.json`) es `["ETHEREUM", "POLYGON", "SOLANA", "TRON", "BSC", "BITCOIN", "BASE", "ALGORAND"]` — **NO incluye Stellar** y opera sobre cuentas internas K3. **Descartada para TRAMA.**
- **Koywe Crypto API (`docs-crypto.koywe.com` / `https://api.koywe.com/rest`):** API B2B2C no custodial de On-Ramp y Off-Ramp directo hacia/desde direcciones de blockchain del usuario. Verificado en vivo mediante `GET https://api.koywe.com/rest/token-currencies/USDC%20Stellar` (`HTTP 200`, `_id: "668811fe841be698910f0140"`, `symbol: "USDC Stellar"`). **Esta es la API exacta que corresponde al modelo no custodial de TRAMA.**

### 3 y 4. Verificación en vivo de los corredores `CLP -> USDC Stellar` y `USDC Stellar -> CLP`
Consultados en vivo contra `POST https://api.koywe.com/rest/quotes` (`executable: false`):
- **On-Ramp (`300.000 CLP -> USDC Stellar`):** entrega **`289.713979 USDC`** (`exchangeRate: 1017.02 CLP/USDC`, `koyweFee: 5.355 CLP` [`1.5% + 19% IVA = 1.785%`], `networkFee: 0`).
- **Off-Ramp (`300 USDC Stellar -> CLP`):** entrega **`296.115 CLP`** (`exchangeRate: 1004.99 CLP/USDC`, `koyweFee: 5.355 USDC`, `networkFee: 0`).

### 5 y 6. Monedas, límites y métodos de pago disponibles con `"USDC Stellar"`
| País / Moneda | Rango verificado por operación | Métodos de pago / retiro verificados | Documento requerido |
|---|---|---|---|
| **Chile (`CLP`)** | `1.000` a `8.500.000 CLP` | `KHIPU` (transferencia bancaria automatizada instantánea) y `WIRECL` (transferencia bancaria estándar) | `RUT` |
| **México (`MXN`)** | `500` a `500.000 MXN` | `WIREMX` (SPEI) | `CURP` / `RFC` |
| **Colombia (`COP`)** | `50.000` a `41.000.000 COP` | `PSE`, `BREB` | `CC` / `NIT` |
| **Perú (`PEN` / `USD-PE`)** | `100..30.000 PEN` / `5..8.000 USD` | `WIREPE`, `QRI_PE` | `DNI` / `CE` |
| **Argentina (`ARS`)** | `1.000` a `8.500.000 ARS` | `WIREAR` (CVU / CBU / Alias) | `CUIT` / `CUIL` |
| **Brasil (`BRL`)** | `250` a `45.000 BRL` | `PIX` | `CPF` |

### 7 y 8. Requisitos KYB / KYC y uso directo por usuarios finales
- **Partner (TRAMA):** Requiere onboarding comercial/KYB con Koywe para recibir `KOYWE_CLIENT_ID` y `KOYWE_CLIENT_SECRET`.
- **Usuarios finales (contratantes y prestadores):** Pueden operar directamente bajo modelo B2B2C. Koywe ofrece **Hosted KYC Link** (flujo alojado por Koywe donde el usuario verifica su RUT y cuenta bancaria sin que TRAMA almacene documentos de identidad ni datos bancarios sensibles, cumpliendo estrictamente `AGENTS.md`) o KYC delegado vía `/accounts`.

### 9 y 10. Comisiones, vigencia de cotizaciones y ciclo de estados
- **Vigencia:** Las cotizaciones indicativas (`executable: false`) son públicas y sin bloqueo de tasa; las cotizaciones ejecutables (`executable: true`, autenticadas con JWT de partner + email del usuario) tienen vigencia de **5 minutos** (`quoteId` pasa a `POST /rest/orders`).
- **Estados de orden:** `WAITING` -> `PENDING` -> `EXECUTING` -> `IN_PROGRESS` -> `DELIVERED` (estados de excepción: `INVALID_WITHDRAWALS_DETAILS`, `REJECTED`).

### 11, 12 y 13. Compatibilidad con `G-address`, `M-address` y Smart Accounts `C-address` (`CAP-0067`)
- **Cuentas clásicas `G...`:** Totalmente compatibles en On-Ramp (requieren `changeTrust` previa hacia `USDC`) y en Off-Ramp (pueden enviar transacciones clásicas `payment` con `MEMO_ID` o `MEMO_TEXT` hacia la dirección de liquidación de Koywe).
- **Smart Accounts `C...` (Passkeys):**
  - *Nivel protocolo Stellar (`CAP-0067`):* `USDC_SAC` es el wrapper oficial SEP-41 del mismo USDC clásico, por lo que una `C...` recibe USDC sin necesidad de trustline.
  - *Restricción real de Koywe Crypto API:* (a) En **On-Ramp**, los validadores de `destinationAddress` de rampas Stellar suelen validar `StrKey` clásico `G...` (56 caracteres Ed25519) salvo habilitación explícita de `C...` por Koywe (consulta ya enviada al equipo de Koywe). (b) En **Off-Ramp**, una invocación Soroban `USDC_SAC.transfer(from: C..., to, amount)` **no lee el `Memo` externo del sobre Stellar**; bajo `CAP-0067`, Soroban solo transporta un identificador numérico de 64 bits si Koywe entrega una `MuxedAddress` `M...` (`MEMO_ID`). Si Koywe exige `MEMO_TEXT` alfanumérico, una `C...` no puede adjuntarlo directamente sin que Koywe habilite una dirección de depósito dedicada por orden o soporte `M...`.
  - **Decisión de seguridad:** `KoyweRampAdapter.checkStellarAddressCompatibility()` reporta `directlySupported: false` para `C...` con diagnóstico explícito `CAP-0067`, **sin introducir cuentas intermediarias custodiales** en TRAMA.

### 14 y 15. Conciliación, webhooks privados y SDK
- **Webhooks privados B2B2C:** Koywe envía notificaciones servidor-a-servidor para `payment_created`, `payment_received`, `crypto_tx_sent`, `crypto_delivered`, `fiat_sent`, `fiat_delivered`, `payment_expired`, `wire_order_canceled` y `payment_rejected_by_compliance`. Estos webhooks son privados de conciliación interna (no forman parte de la API pública aplazada).
- **SDK:** La integración recomendada en Node.js 22+ es directa vía REST (`fetch` nativo tipado con validación estricta en `KoyweRampAdapter`), evitando dependencias pesadas de widget frontend en servidor.

### 16, 17 y 18. Comportamiento real del Sandbox y separación respecto a Stellar Testnet
- La guía oficial de pruebas de Koywe establece que los pagos de prueba con **Khipu están limitados a montos `< 50 USD`**, mientras que las transferencias `WIRECL` no se autoliquidan en pruebas sin simulación manual del soporte de Koywe.
- Además, el activo `"USDC Stellar"` de Koywe no utiliza el emisor/SAC de prueba de TRAMA en Stellar Testnet (`GBBD47IF...` / `CBIELTK6...`).
- **Regla arquitectónica aplicada:** Se mantienen estrictamente separados:
  1. **TRAMA Stellar Testnet** (`USDC` de prueba sin valor monetario real).
  2. **Koywe Sandbox** (pruebas de rampa `< 50 USD` cuando Koywe entregue `KOYWE_CLIENT_ID` y `KOYWE_CLIENT_SECRET`).
  3. **Mainnet** (fuera de alcance durante Full Orbit; cero operaciones con dinero real).

---

## 2. Separación estricta de responsabilidades financieras en UI y Dominio

| Componente | Rol exacto en TRAMA | Lo que NUNCA debe hacer |
|---|---|---|
| **Reflector (`SEP-40`)** | Referencia informativa on-chain (`CLP`, `ARS`, `BRL`, `MXN`, `COP`, `PEN`, `EUR`, `USD`) | Nunca se presenta como tasa garantizada de conversión bancaria |
| **Koywe (`KoyweRampAdapter`)** | Cotización del proveedor de rampa (`koyweFee`, `exchangeRate`, vigencia de 5 min en órdenes ejecutables) | Nunca custodia el escrow del acuerdo ni simula transferencias ficticias |
| **USDC (`SEP-41` SAC)** | Activo único de liquidación pactado en el acuerdo | No varía frente a fluctuaciones del tipo de cambio local |
| **Trustless Work V2** | Custodia no custodial, aprobaciones y liberación por hitos | No interviene en rieles bancarios ni retiene PII |

---

## 3. Credenciales necesarias cuando Koywe responda al correo enviado

Cuando el equipo de Koywe responda a la solicitud de acceso Sandbox, solo se requieren estas variables **exclusivamente en el servidor** (Vercel `trama-full-orbit`, jamás con `NEXT_PUBLIC_`):

- `KOYWE_CRYPTO_API_BASE_URL` (`https://api.koywe.com/rest` o URL de staging indicada por Koywe)
- `KOYWE_CLIENT_ID`
- `KOYWE_CLIENT_SECRET`
- `KOYWE_WEBHOOK_SECRET` (secreto de verificación de firma para el futuro webhook privado `/api/webhooks/koywe`)
