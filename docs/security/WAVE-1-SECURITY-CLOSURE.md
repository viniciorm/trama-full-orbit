# Ola 1 — Cierre de Hallazgos de Seguridad y Gobernanza (`SEC-01` a `SEC-05`)

**Rama:** `feature/full-orbit`  
**Suite de regresión automatizada:** `tests/unit/security-wave1-regressions.test.ts`

---

## Resumen consolidado de cierre

| ID | Severidad | Hallazgo original (Auditorías Party-mode) | Estado en Ola 1 | Prueba de regresión |
|---|---|---|---|---|
| **SEC-01** | **CRÍTICA** | Aceptación de acuerdo sin firma criptográfica (`POST /api/agreements/[slug]/accept`) + listado público de slugs de acuerdos de usuarios + sufijo corto de 24 bits | **CERRADO** | `SEC-01` en `security-wave1-regressions.test.ts` |
| **SEC-02** | **CRÍTICA** | Bypass potencial en `verifySignedEscrowXdrFirewall` para cuentas `C...` + falta de token criptográfico vinculante entre `/tx/prepare` y `/tx/submit` + fondeo parcial `> 0` pero `< totalAmountUsdc` | **CERRADO** | `SEC-02` en `security-wave1-regressions.test.ts` |
| **SEC-03** | **ALTA** | Generación efímera de llaves `admin`/`disputeResolver` en `/tmp` serverless y ausencia de opción de árbitro `G...` no custodial por acuerdo | **CERRADO** | `SEC-03 & SEC-05` en `security-wave1-regressions.test.ts` |
| **SEC-04** | **ALTA** | Rate-limiting y bloqueo por fuerza bruta de PIN de 6 dígitos únicamente en memoria RAM volátil de proceso serverless + lectura de `x-forwarded-for` antes que `x-vercel-forwarded-for` | **CERRADO** | `SEC-04 & SEC-05` en `security-wave1-regressions.test.ts` |
| **SEC-05** | **ALTA** | Fallback de secreto criptográfico en producción/Vercel + reutilización sin separación HKDF por propósito + ausencia de tope de patrocinio por acuerdo y en `FeeBump` | **CERRADO** | `SEC-03 & SEC-05` y `SEC-04 & SEC-05` en `security-wave1-regressions.test.ts` |

---

## Detalle técnico por hallazgo (Sección 11)

### `SEC-01` — Secuestro de rol contraparte sin firma y enumeración de acuerdos
- **Gravedad:** Crítica.
- **Impacto:** Un tercero que conociera o enumerara el `slug` de un acuerdo en estado `awaiting_acceptance` podía invocar `POST /api/agreements/[slug]/accept` enviando su propia dirección sin demostrar posesión de la llave privada, bloqueando al verdadero prestador/contratante.
- **Evidencia y pasos de reproducción (pre-fix):** `GET /api/agreements` devolvía los últimos acuerdos creados por usuarios (exponiendo sus `slug`s con solo 3 bytes aleatorios) y `POST /api/agreements/<slug>/accept` con `{ "providerAddress": "G_ATACANTE..." }` respondía `200 OK` sin desafío firmado.
- **Mitigación implementada:**
  1. `GET /api/agreements/[slug]/accept?address=...` emite un desafío SEP-10 no transmisible (`sequence = 0`, `manageData: trama_accept_auth`, MAC con llave HKDF dedicada `'accept-challenge-hmac'` y ventana de 5 minutos).
  2. `POST /api/agreements/[slug]/accept` exige `requireCryptographicProof: true`, verificando la firma Ed25519 sobre el hash XDR del desafío y ejecutando transición atómica condicional (`WHERE status = 'awaiting_acceptance'`).
  3. `slugifyTitle()` ampliado a **64 bits de entropía CSPRNG** (`crypto.randomBytes(8).toString('hex')`).
  4. `listRecentAgreements()` filtra estrictamente `WHERE is_demo = true` para que los acuerdos reales de usuarios jamás aparezcan en listados públicos.
- **Criterio de cierre:** Cualquier `POST /accept` sin firma válida devuelve `401/403` y ningún acuerdo con `isDemo = false` aparece en `GET /api/agreements`. Verificado en verde.

---

### `SEC-02` — Firewall XDR para Smart Accounts `C...`, vinculación HMAC `/tx/prepare -> /tx/submit` y verificación de monto total en `fund_escrow`
- **Gravedad:** Crítica.
- **Impacto:** (a) El firewall original solo verificaba firmas externas Ed25519 cuando `expectedSigner` empezaba con `G...`; al habilitar `C...`, un XDR sin entrada de autorización firmada por esa `C...` o con `sorobanCredentialsSourceAccount` debía ser bloqueado antes de cualquier envío/patrocinio. (b) Un cliente podía llamar directamente a `/tx/submit` saltándose la validación de PIN en `/tx/prepare`, o depositar `0.01 USDC` en un acuerdo de `100.00 USDC`.
- **Evidencia y pasos de reproducción (pre-fix):** En `trustless-work-v2-adapter.ts`, la verificación criptográfica estaba dentro de `if (isValidClassicStellarAddress(params.expectedSigner))`; en `agreement-service.ts`, `fund_escrow` solo comprobaba `onChainBalance > 0n`.
- **Mitigación implementada:**
  1. `verifySignedEscrowXdrFirewall` inspecciona obligatoriamente `invokeOp.auth` cuando `expectedSigner` es `C...`: exige **cero** entradas `sorobanCredentialsSourceAccount`, exige una entrada `sorobanCredentialsAddress` o `sorobanCredentialsAddressV2` (`CAP-0071-02`) cuya dirección sea exactamente `expectedSigner` con `signature !== scvVoid` y `rootInvocation` apuntando a `(expectedTargetContractId, functionName)`.
  2. Todos los métodos `prepare*Transaction` emiten un `prepareToken` firmado con HMAC-SHA256 (`createPrepareOperationToken`, TTL 5 min) que sella `{ slug, operationType, actorAddress, contractId, invocationTargetContractId, milestoneIndex, evidenceCommitment }`, y `/api/agreements/[slug]/tx/submit` exige `requirePrepareToken: true`.
  3. `confirmAndPersistSignedOperation` verifica en `fund_escrow` que `observedStroops >= requiredStroops` (`agreement.totalAmountUsdc`).
- **Criterio de cierre:** XDRs `C...` sin auth firmada, con `sourceAccount` auth, con `prepareToken` alterado o con fondeo inferior al total pactado son rechazados con `403`/`422`. Verificado en verde.

---

### `SEC-03` — Gobernanza no custodial de disputas y prohibición de llaves efímeras en `/tmp` serverless
- **Gravedad:** Alta.
- **Impacto:** Si faltaban `TRAMA_TESTNET_ADMIN_SECRET` / `TRAMA_TESTNET_RESOLVER_SECRET` en un despliegue serverless, generar llaves aleatorias en memoria/`/tmp` podía dejar acuerdos huérfanos de `dispute_resolver` tras un reciclaje de instancia. Además, las partes no podían designar un árbitro `G...` independiente al crear el acuerdo.
- **Mitigación implementada:**
  1. `getOrBootstrapTramaRoleInfra()` falla en modo cerrado (`HTTP 503 SERVER_INFRA_SECRETS_REQUIRED`) en Vercel o `NODE_ENV === 'production'` si no están configurados los secretos explícitos de entorno.
  2. Se incorporó `arbiterAddress` opcional (`G...` no custodial) en `agreements`, validando ausencia de conflicto de interés (`arbiterAddress !== clientAddress` y `arbiterAddress !== providerAddress`), inyectándolo como `dispute_resolver` en el contrato oficial Trustless Work V2 y mostrándolo con total transparencia en la interfaz.
- **Criterio de cierre:** Fallo cerrado verificado con `VERCEL='1'` y rechazo de conflicto de interés verificado.

---

### `SEC-04` — Persistencia en PostgreSQL del bloqueo por fuerza bruta de PIN/QR y extracción segura de IP en Vercel
- **Gravedad:** Alta.
- **Impacto:** En funciones serverless, un `Map` en memoria se reinicia en cada cold start o instancia paralela, debilitando el límite de 5 intentos fallidos sobre el PIN presencial de 6 dígitos; asimismo, `x-forwarded-for` puede contener cabeceras previas si no se prioriza `x-vercel-forwarded-for`.
- **Mitigación implementada:**
  1. `agreements` almacena `failedCheckinAttempts` y `checkinLockedUntil` en PostgreSQL: al 5.º intento fallido de PIN o QR, el acuerdo queda bloqueado por 10 minutos de forma atómica e independiente de cuántas instancias serverless o IPs utilice el atacante.
  2. Nueva tabla `rate_limit_windows` + `enforcePersistentRateLimit()` en PostgreSQL para todos los endpoints de escritura/faucet, priorizando `x-vercel-forwarded-for` en `extractClientIp()`.
- **Criterio de cierre:** 5 intentos fallidos bloquean el check-in en PostgreSQL incluso limpiando por completo el limitador en memoria (`resetRateLimiterForTests()`) entre cada intento. Verificado en verde.

---

### `SEC-05` — Aislamiento criptográfico HKDF por propósito, fallo cerrado de secretos en servidor y límites de patrocinio
- **Gravedad:** Alta.
- **Impacto:** Usar un secreto por defecto en producción o compartir la misma clave derivada entre AES-256-GCM y HMACs viola el principio de separación criptográfica; además, el patrocinio de comisiones requiere límites estrictos por transacción y por acuerdo.
- **Mitigación implementada:**
  1. `resolveMasterServerSecret()` exige `TRAMA_PIN_ENCRYPTION_SECRET` de al menos 32 caracteres en `VERCEL === '1'` o `NODE_ENV === 'production'` (fallo cerrado `503`).
  2. `derivePurposeKey()` con `HKDF-SHA256` deriva subclaves criptográficamente independientes para `'checkin-pin'` (`enc:v2:`), `'challenge-hmac'`, `'accept-challenge-hmac'` y `'prepare-token-hmac'`, conservando lectura compatible de `enc:v1:` en desarrollo/demos.
  3. Tope máximo de comisión en `FeeBumpTransaction` (`<= 5_000_000 stroops` = `0.50 XLM`) y contador persistente `sponsoredOpsCount` en PostgreSQL con límite de `15` operaciones patrocinadas por acuerdo.
- **Criterio de cierre:** Fallo cerrado sin secreto en Vercel, cifrado `enc:v2:` verificado y rechazo `429 AGREEMENT_SPONSORSHIP_LIMIT_REACHED` al alcanzar 15 operaciones patrocinadas. Verificado en verde.
