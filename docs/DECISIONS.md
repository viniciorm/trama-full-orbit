# DECISIONS.md — Registro de Decisiones Arquitectónicas (ADRs) e Incertidumbres

## ADR-001: Construcción limpia como Monolito Modular Hexagonal

- **Estado:** Aceptada
- **Contexto:** TRAMA necesita iterar rápido en Stellar Testnet con un equipo acotado, manteniendo independencia frente a proveedores externos y capacidad futura de integrarse vía API/webhooks con plataformas como CulturaGO.
- **Decisión:** Construir desde cero un monolito modular en TypeScript (**Node.js 22+**, **Next.js App Router PWA**, **PostgreSQL 16 + Drizzle + `pg-boss`**), aislando integraciones tras puertos de dominio (`EscrowPort`, `WalletAuthPort`, `EvidenceStoragePort`, `FxRatePort`, `RampPort`).
- **Consecuencias:** Despliegue simple, consistencia transaccional ACID sobre la máquina de estados y facilidad para exponer endpoints B2B (`/api/v1`) en P1 sin reescribir lógica de negocio.

---

## ADR-002: Reutilizar Trustless Work (`multi-release`) en lugar de contratos Soroban propios

- **Estado:** Aceptada
- **Contexto:** Desarrollar contratos de escrow en Rust/Soroban desde cero exige gestionar renta de almacenamiento (`TTL`), casos borde de reembolso/disputa y auditorías externas costosas.
- **Decisión:** Adoptar **Trustless Work (`multi-release`)** consumido exclusivamente a través de un adaptador backend de TRAMA (nunca exponiendo la API key en cliente) con inspección criptográfica del XDR devuelto antes de solicitar la firma del usuario.
- **Consecuencias:** Se reutiliza infraestructura no-custodial ya auditada por Runtime Verification y compatible con acuerdos de 1 o múltiples hitos en `USDC`.

---

## ADR-003: Estrategia de Wallets `G...` Abstraídas en P0 y Diferimiento de Smart Accounts `C...` a P2

- **Estado:** Aceptada
- **Contexto:** `passkey-kit` carece de auditoría independiente y `Launchtube` fue retirado. La alternativa auditada para Passkeys es `smart-account-kit` (OpenZeppelin `C...`) + `OpenZeppelin Relayer`, pero la API REST de Trustless Work construye `unsignedXdr` esperando cuentas clásicas `G...` como `signer` externo.
- **Decisión:**
  1. Prohibir el uso de `passkey-kit` y `Launchtube`.
  2. Implementar `WalletAuthPort` en **P0** sobre cuentas clásicas **`G...`** mediante dos adaptadores: (a) wallet embebida no-custodial para móvil con patrocinio de comisiones vía `FeeBumpTransaction` (`G_SPONSOR` protegido por firewall XDR) y activación automática de trustline `USDC`, y (b) `Stellar Wallets Kit v2` (`@creit-tech/stellar-wallets-kit`) para billeteras externas.
  3. Posponer el adaptador `smart-account-kit` (`C...`) a **P2**, condicionado a un spike técnico de compatibilidad con Trustless Work v2 / invocación directa Soroban.
- **Consecuencias:** Se elimina el riesgo de bloqueo técnico en el MVP sin sacrificar una experiencia móvil libre de XLM ni frases semilla para usuarios no-cripto.

---

## ADR-004: Cero PII On-Chain y Espejo Local de Auditoría ante Purga de 7 Días en RPC

- **Estado:** Aceptada
- **Contexto:** Las evidencias de eventos contienen rostros, propiedad intelectual y documentos tributarios protegidos por leyes de datos personales. Paralelamente, Stellar RPC purga `getTransaction` y `getEvents` tras ~7 días en nodos estándar.
- **Decisión:**
  1. Almacenar archivos únicamente en buckets S3/R2 privados servidos mediante URLs pre-firmadas efímeras.
  2. Sellar cada entrega con `SHA-256(canonical_manifest_json || salt_256_bits)` y registrar on-chain únicamente referencias opacas/hashes.
  3. Persistir sincrónicamente cada confirmación de Stellar RPC en una tabla append-only `chain_audit_events` en PostgreSQL.
- **Consecuencias:** Cumplimiento estricto de privacidad y trazabilidad auditable permanente aunque expire la ventana de retención del nodo RPC público.

---

## ADR-005: Entrada MVP por Acuerdo Directo Compartible (BYOC) en lugar de Marketplace Abierto

- **Estado:** Aceptada
- **Contexto:** Un tablón abierto de solicitudes requiere liquidez bilateral inmediata por ciudad y especialidad, y añade pasos innecesarios cuando contratante y prestador ya conversan por WhatsApp o provienen de plataformas asociadas como CulturaGO.
- **Decisión:** Centrar el MVP (P0) en **Acuerdos Directos compartibles por enlace** basados en plantillas operativas (*Smart Briefs*), dejando el descubrimiento abierto y tablón de solicitudes para P2 sobre la base de perfiles con historial verificado.
- **Consecuencias:** Menor tiempo de salida al mercado, distribución viral vía WhatsApp y alineación directa con el modelo headless B2B2C.

---

## ADR-006: Descarte de Gaian para Chile y Adopción de Estándar SEP-24 + Liquidación Fija en USDC

- **Estado:** Aceptada
- **Contexto:** Gaian concentra sus rieles productivos verificados en pagos QR del Sudeste Asiático (`VND`, `THB`, `PHP`), sin soporte bancario `CLP` comprobado en Chile ni auditoría pública. Por otro lado, los servicios locales suelen cotizarse en `CLP`.
- **Decisión:**
  1. Descartar Gaian en P0/Chile y estandarizar `RampPort` sobre **Stellar SEP-24 / SEP-10 / SEP-12** (operando con faucet/mock explícito en Testnet P0 y evaluando anchors con cobertura chilena verificada en P1).
  2. Fijar toda custodia on-chain en montos nominales exactos de `USDC`, utilizando **Reflector (`SEP-40`)** en P1 exclusivamente como consulta *read-only* para mostrar equivalencia referencial `CLP` al crear el acuerdo.
- **Consecuencias:** Se evita vendor lock-in con una rampa sin liquidez local y se elimina el riesgo de insolvencia cambiaria dentro del contrato de custodia.

---

## ADR-007: Gobernanza Anti-Ghosting sin Custodia Unilateral en Servidor

- **Estado:** Aceptada
- **Contexto:** Si el contratante desaparece después de recibir el servicio, el pago queda retenido; pero si el servidor web de TRAMA posee una llave caliente capaz de liberar cualquier escrow por sí sola, se introduce un punto único de fallo catastrófico.
- **Decisión:** Mantener al contratante como `approver`/`releaseSigner` en el flujo normal, establecer ventanas SLA explícitas por tipo de hito (24 h para check-in presencial validado, 48–72 h hábiles para entregables digitales) y derivar los vencimientos no respondidos al flujo formal de disputa resuelto por una cuenta **`disputeResolver` Multisig 2-de-3** aislada fuera del backend web.
- **Consecuencias:** Equilibra protección real al prestador con seguridad no-custodial verificable.

---

## Registro de Incertidumbres Técnicas a Validar (Spikes Previos)

Las siguientes incógnitas no deben asumirse sin prueba empírica antes de comprometer fases posteriores:

| ID | Incertidumbre técnica | Cómo se validará | Cuándo |
| :--- | :--- | :--- | :--- |
| **INC-01** | Comportamiento exacto de Trustless Work API (`v1` vs `v2 Beta`) cuando la transacción `unsignedXdr` es envuelta posteriormente en una `FeeBumpTransaction` patrocinada por `G_SPONSOR` (envío directo por Stellar RPC vs endpoint `/helper/send-transaction` de TW). | Spike de 0.5 días en Testnet enviando XDR envuelto en `FeeBump` a `soroban-testnet.stellar.org` y verificando indexación en TW (`get-escrow-by-contract-ids`). | Inicio de Fase 1 (P0) |
| **INC-02** | Proveedor concreto de signer `G...` embebido no-custodial en móvil (WebAuthn PRF local encriptado + recuperación vs proveedor MPC/embebido con exportación Ed25519 Stellar) que ofrezca menor fricción en iOS Safari y Android Chrome. | Prueba comparativa en dispositivos móviles reales midiendo tiempo de creación y recuperación multi-dispositivo. | Inicio de Fase 1 (P0) |
| **INC-03** | Soporte nativo de cuentas contrato `C...` (`smart-account-kit`) y `SEP-45` en Trustless Work API v2 e indexador oficial de TW. | Prueba en sandbox aislando invocación Soroban con `OpenZeppelin Relayer`. | Previo a Fase 3 (P2) |
| **INC-04** | Disponibilidad operativa, comisiones, tiempos de liquidación bancaria y requisitos KYC (`SEP-12` / `SEP-24`) de anchors Stellar con soporte `CLP` activo en Chile para personas naturales y productoras. | Due diligence comercial y prueba real en Mainnet con montos mínimos antes de abrir piloto con dinero real. | Previo a Fase 2 (P1) |
