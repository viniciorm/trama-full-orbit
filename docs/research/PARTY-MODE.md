# PARTY-MODE.md — Evaluación Crítica Multidisciplinaria de TRAMA

Registro consolidado de la sesión crítica ejecutada con tres paneles independientes cubriendo ocho especialidades: **Arquitectura de Software**, **Stellar y Soroban**, **Trustless Work**, **Smart Wallets**, **Seguridad**, **UX/UI**, **Diseño de Producto** y **Negocio y Adopción**.

---

## 1. Crítica a la propuesta de valor y diferenciación

### Riesgo detectado: "La trampa del wrapper de escrow"
- **Producto y Negocio** advirtieron que si TRAMA solo ofrece una interfaz amigable encima de Trustless Work, fracasará por dos motivos:
  1. **Ambigüedad operativa:** en eventos en vivo las disputas rara vez nacen por mala fe pura, sino por acuerdos vagos en WhatsApp (*horarios de montaje, pruebas de sonido, formato de entrega, cancelaciones a última hora*). Un escrow sin alcance estructurado solo traslada la discusión a un botón de disputa imposible de arbitrar.
  2. **Desintermediación rápida:** cuando una productora y un técnico trabajan juntos por segunda o tercera vez, ya existe confianza básica; si TRAMA solo aporta custodia y cobra comisión, volverán a transferencias bancarias directas.

### Diferenciación acordada (*Wedge* de producto)
TRAMA debe posicionarse como **Orden de Trabajo Operativa + Bitácora Ligera de Terreno + Historial Portátil de Cumplimiento**:
- **Smart Briefs por rubro:** plantillas rápidas con hitos reales de eventos (ej. *Check-in en recinto* + *Entrega post-evento* + política de cancelación).
- **Orden administrativo para el contratante:** centraliza acuerdos, respaldos tributarios (ej. adjunto de Boleta de Honorarios en Chile) y comprobantes de pago auditables cuando coordina decenas de proveedores por fecha.
- **Activo reputacional para el prestador:** historial verificable de turnos cumplidos y pagados que sirve como credencial portátil ante nuevos clientes y plataformas como **CulturaGO**.

---

## 2. Crítica al flujo inicial de 9 pasos

Los paneles de **Arquitectura**, **UX/UI** y **Producto** coincidieron en reformular el flujo lineal original:

1. **Cortar el Marketplace abierto en P0 (Pasos 1 y 2 originales):**
   - Exigir "publicar solicitud abierta" en el MVP introduce el problema de liquidez en frío (huevo y gallina por ciudad/especialidad) y choca con cómo se contrata realmente en eventos (recomendación directa por WhatsApp) y con integraciones futuras como **CulturaGO** (donde el *match* ya llega hecho).
   - **Reemplazo P0:** **Acuerdo Directo por Enlace Compartible (*Bring-Your-Own-Counterparty*)** con vista previa inmediata en WhatsApp.
2. **Convertir pasos lineales en máquina de estados con casos borde:**
   - **Acuerdo aceptado pero nunca fondeado:** en eventos, bloquear agenda sin garantía perjudica al profesional. Ningún acuerdo pasa a `FUNDED_ACTIVE` sin depósito confirmado en red, e incluye vencimiento automático (`EXPIRED_UNFUNDED`).
   - **Anticipos y cumplimiento por etapas:** usar `multi-release` de Trustless Work (1 o 2 hitos en P0) en lugar de obligar siempre a un pago único al final.
   - **Silencio del aprobador (*Ghosting*):** si el contratante no responde tras la entrega de evidencia sellada, no puede quedar el capital congelado indefinidamente; se define ventana SLA explícita por tipo de hito (24 h para check-in presencial QR/PIN; 48–72 h hábiles para entregables digitales) con escalamiento formal a resolución auditable.

---

## 3. Tensiones técnicas y cómo se resolvieron

### Tensión A: UX móvil sin fricción (`C...` Passkeys) vs. Compatibilidad real con Trustless Work (`G...`)
- **Smart Wallets / UX:** exigir a un fotógrafo o sonidista en terreno instalar una extensión de navegador o anotar 12 palabras destruye la adopción móvil.
- **Protocolo / Trustless Work / Seguridad:**
  - `passkey-kit` no tiene auditoría independiente y `Launchtube` está retirado/archivado: **vetados**.
  - `smart-account-kit` (OpenZeppelin `C...`) + `OpenZeppelin Relayer` es el camino auditado para Passkeys, pero una cuenta `C...` no puede ser `sourceAccount` externo de una transacción Stellar clásica, mientras que la API REST de Trustless Work espera llaves `G...` como `signer` para construir `unsignedXdr`.
- **Resolución consensuada:** abstraer `WalletAuthPort`. En **P0**, operar con cuentas clásicas **`G...`** 100% compatibles con Trustless Work mediante wallet embebida no-custodial en móvil + patrocinio de XLM con `FeeBumpTransaction` + creación guiada de trustline `USDC` (y `Stellar Wallets Kit v2` opcional). Diferir `smart-account-kit` (`C...`) a **P2** tras validar en un spike la integración limpia con Trustless Work v2 / Soroban directo.

### Tensión B: Protección anti-ghosting vs. Riesgo de custodia centralizada
- **Producto/UX:** pidió liberación automática desde el backend cuando venza el SLA de revisión.
- **Seguridad:** vetó mantener una llave caliente única en el servidor web con poder de liberar fondos unilateralmente (riesgo regulatorio y vector crítico de robo ante intrusión).
- **Resolución consensuada:** en flujo normal solo libera el contratante (`approver`/`releaseSigner`); ante SLA vencido con evidencia sellada, se dispara el flujo de disputa de Trustless Work resuelto por una cuenta **`disputeResolver` Multisig 2-de-3** aislada fuera del servidor de aplicaciones.

### Tensión C: Precios locales en `CLP` y ausencia de Gaian en Chile
- **Seguridad / Protocolo:** Gaian carece de auditoría pública y sus rieles reales verificados están en el Sudeste Asiático (`VND`, `THB`, `PHP`), sin soporte bancario `CLP` comprobado en Chile. A su vez, acoplar contratos on-chain a un oráculo FX dinámico expone al escrow a descalce de colateral o riesgos de manipulación (antecedente YieldBlox feb 2026).
- **Negocio / UX:** los trabajadores de eventos en Chile negocian en `CLP`, no en `USDC`.
- **Resolución consensuada:**
  1. Descartar Gaian y diseñar `RampPort` bajo estándares abiertos de Stellar (`SEP-24` / `SEP-10` / `SEP-12`), usando faucet/mock transparente en Testnet (P0) y anchors locales verificados en Mainnet (P1).
  2. Custodiar y liquidar on-chain montos nominales fijos en `USDC`, usando **Reflector (`SEP-40`)** en P1 solo en modo lectura al crear el acuerdo para mostrar el equivalente referencial en `CLP` con total transparencia.

### Tensión D: Privacidad de evidencias y purga de 7 días en Stellar RPC
- **Seguridad / Arquitectura:** subir fotos de eventos, contratos o identificaciones a blockchain o IPFS público vulnera privacidad y derechos de imagen; por otro lado, consultar `getTransaction` / `getEvents` directo a Stellar RPC falla pasados ~7 días.
- **Resolución consensuada:** binarios en bucket S3/R2 privado con Pre-signed URLs; on-chain solo identificadores opacos y compromiso `SHA-256(canonical_manifest || salt_256b)`; persistencia inmediata de todo recibo/evento confirmado en tabla append-only `chain_audit_events` en PostgreSQL.

---

## 4. Matriz Qué Construir vs. Qué Reutilizar vs. Qué Descartar

| Categoría | Elementos |
| :--- | :--- |
| **Construir (Core propio de TRAMA)** | Máquina de estados de acuerdos, plantillas *Smart Briefs*, enlaces compartibles WhatsApp-first, check-in presencial QR/PIN, bóveda privada de evidencias selladas con `SHA-256`, espejo de auditoría `chain_audit_events`, firewall de patrocinio `FeeBump`, y futura API/webhooks B2B (`/api/v1`) para plataformas como **CulturaGO**. |
| **Reutilizar del ecosistema Stellar** | Contratos `multi-release` auditados de **Trustless Work**, `USDC` vía **SAC (`SEP-41`)**, `@stellar/stellar-sdk` v16+, **Stellar RPC**, `FeeBumpTransaction` nativo, `@creit-tech/stellar-wallets-kit` v2, estándares `SEP-10`/`SEP-24` (P1) y oráculo **Reflector `SEP-40`** en modo lectura (P1). |
| **Descartar / Evitar en MVP** | Desarrollo de contratos Soroban propios en Rust, `passkey-kit` + `Launchtube`, integración de **Gaian** para Chile, oráculos FX on-chain dentro de la liquidación, chat interno propio y marketplace público en frío en P0. |
