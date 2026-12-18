# ROADMAP.md — Plan de Desarrollo y Estimación de Esfuerzo

El roadmap prioriza cerrar **flujos completos, probados y auditables** en Stellar Testnet antes de expandir integraciones o canales de distribución.

> **Base de estimación:** 1 a 2 desarrolladores full-stack TypeScript apoyados por agentes de ingeniería, trabajando sobre monolito modular.

---

## Fase 0 — Fundamentos y Validación de Spikes Críticos (Semana 1 · ~3–4 días)

**Objetivo:** Despejar las incertidumbres `INC-01` e `INC-02` en Stellar Testnet y dejar operativa la base del proyecto.

- Inicialización del monorepo/monolito modular (`Node.js 22+`, Next.js App Router PWA, TypeScript `strict`, Drizzle + PostgreSQL 16, Vitest, Playwright).
- **Spike `INC-01`:** ciclo mínimo contra `Trustless Work` en Testnet (`deploy` -> `fund` -> `approve` -> `release`) verificando compatibilidad entre `FeeBumpTransaction` patrocinada (`G_SPONSOR`), envío por `Stellar RPC` e indexación en Trustless Work.
- **Spike `INC-02`:** validación en iOS/Android del adaptador `WalletAuthPort` (signer `G...` embebido sin jerga cripto + `Stellar Wallets Kit v2` externo + creación patrocinada de trustline `USDC`).
- **Criterio de salida:** script/test reproducible que liquida un escrow `USDC` de 2 hitos en Stellar Testnet con comisión XLM patrocinada y recibo guardado en PostgreSQL.

---

## Fase 1 — Construcción del MVP P0 en Stellar Testnet (Semanas 2 a 4 · ~3 semanas)

**Objetivo:** Demostrar de punta a punta la contratación, ejecución con evidencia y pago protegido para servicios de eventos.

### Sprint 1.1 — Dominio de Acuerdos y Smart Briefs (Semana 2)
- Máquina de estados completa del acuerdo con bloqueo transaccional y tests unitarios al 100%.
- 3 plantillas operativas iniciales (*Cobertura Foto/Video*, *Técnica Sonido/Iluminación*, *Presentación Artística*).
- Generación de enlaces directos compartibles por WhatsApp con vista previa OpenGraph (sin exponer PII sensible) y expiración automática de acuerdos no fondeados (`TTL` vía `pg-boss`).

### Sprint 1.2 — Custodia Trustless Work, Firewall XDR y Evidencias (Semana 3)
- Implementación productiva de `TrustlessWorkRestAdapter` + inspector/firewall de XDR + guardarraíl automático anti-`op_no_trust`.
- Flujo de **Check-in presencial por QR/PIN** para hitos en recinto.
- Implementación de `S3CompatibleStorageAdapter` privado (compresión de imagen en móvil, subida por Pre-signed URL y sellado `SHA-256(manifest || salt)`).

### Sprint 1.3 — Anti-Ghosting, Trazabilidad y Pulido UX Mobile (Semana 4)
- Temporizadores SLA de revisión (`pg-boss`), apertura de disputas y flujo de resolución mediante cuenta `disputeResolver` Multisig 2-de-3 en Testnet.
- Tabla `chain_audit_events`, página de **Certificado Verificable de Cumplimiento** (recálculo de hash + enlace a transacción en Stellar Testnet) y mock explícito de rampa Testnet.
- Suite E2E móvil con Playwright sobre el flujo completo.
- **Criterio de salida P0:** usuario sin conocimientos de blockchain completa desde el navegador móvil un acuerdo de 2 hitos, registra evidencia, libera el pago en `USDC` Testnet y verifica la trazabilidad histórica.

---

## Fase 2 — Capacidades Complementarias P1 e Integrabilidad B2B (Semanas 5 a 8 · ~3–4 semanas)

**Objetivo:** Preparar operación real controlada en Chile y habilitar consumo desde plataformas asociadas como **CulturaGO**.

- Adaptador `ReflectorSep40Adapter` (`FxRatePort`) para cotización referencial `USD/CLP` con caché y control de frescura al redactar acuerdos.
- Due diligence (`INC-04`) e integración de `RampPort` mediante estándar **Stellar SEP-24 / SEP-10 / SEP-12** con un anchor con soporte bancario `CLP` verificado (o flujo asistido B2B para productoras piloto).
- Exposición de **API REST `/api/v1/agreements`** + webhooks salientes firmados con HMAC (`agreement.funded`, `milestone.checked_in`, `evidence.sealed`, `agreement.settled`) para integración desacoplada con **CulturaGO**.
- Perfil portátil del prestador con historial verificado de cumplimiento.
- Job reconciliador de estado Soroban (`getLedgerEntries`) para detectar operaciones firmadas fuera de la interfaz de TRAMA.

---

## Fase 3 — Escala, Smart Accounts y Red Abierta P2 (Mes 3+ · ~4–6 semanas)

**Objetivo:** Escalar adopción masiva y capacidades empresariales.

- Spike `INC-03` e incorporación de `SmartAccountAdapter` (`smart-account-kit` OpenZeppelin `C...` + `OpenZeppelin Relayer` + recuperación multi-dispositivo) una vez verificada la interoperabilidad completa con los contratos/indexador de Trustless Work.
- Módulo opcional de solicitudes abiertas y directorio público ordenado por reputación liquidada on-chain.
- Herramientas SaaS para productoras recurrentes (nóminas multi-prestador por evento y exportación contable con respaldos tributarios).
- Esquemas de arbitraje institucional multifirma externo para fondos culturales y organizaciones públicas.

---

## Resumen de esfuerzo estimado

| Fase | Alcance | Duración estimada | Esfuerzo (persona-semana) |
| :--- | :--- | :--- | :--- |
| **Fase 0** | Setup + Spikes `INC-01` / `INC-02` en Testnet | 0.5 – 1 semana | 1 – 1.5 |
| **Fase 1 (P0)** | MVP completo mobile-first en Stellar Testnet | 3 semanas | 4.5 – 6 |
| **Fase 2 (P1)** | FX Reflector, Anchor SEP-24 Chile, API CulturaGO, Perfil | 3 – 4 semanas | 5 – 7 |
| **Fase 3 (P2)** | Smart Accounts `C...`, Directorio abierto, Panel Productoras | 4 – 6 semanas | 6 – 10 |
