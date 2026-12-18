# ROADMAP.md — Plan de Evolución por Etapas (Actualizado Fase 02)

El roadmap prioriza entregar primero un **núcleo funcional completo y verificable en Stellar Testnet** con mínima complejidad accidental, desplazando infraestructura avanzada a etapas posteriores sin perder la visión de producto.

---

## Etapa 1 (Actual — Fase 02): Núcleo Funcional MVP en Stellar Testnet

**Objetivo:** Demostrar de extremo a extremo, entre dos sesiones independientes y con `USDC` real de Stellar Testnet, la contratación, custodia por dos hitos, verificación de cumplimiento y pago de un servicio profesional (escenario: **fotógrafo de eventos**).

### Alcance incluido
- **Acuerdos Directos compartibles por enlace:** creación del acuerdo en `USDC` con 2 hitos diferenciados, referencia visual `CLP` de solo lectura vía **Reflector (`SEP-40`)** y aceptación por la contraparte desde una sesión independiente.
- **Wallets no-custodiales vía `WalletAuthPort`:** integración con **`Stellar Wallets Kit v2`** (cuentas `G...`) y asistente transparente de preparación en Testnet (activación Friendbot, trustline `USDC` y obtención de `USDC` de prueba vía DEX Testnet firmada por el propio usuario).
- **Custodia y pagos por hitos con Trustless Work Multi-Release V2:** despliegue del contrato oficial en Testnet, fondeo total, aprobación por identidad autorizada, liberación parcial (Hito 1) y liberación final (Hito 2), con rechazo de operaciones no autorizadas y protección contra pagos duplicados.
- **Verificación de cumplimiento en 2 etapas:**
  - *Hito 1:* Check-in presencial mediante código PIN / QR verificable.
  - *Hito 2:* Registro de entrega fotográfica con metadatos y huella criptográfica `SHA-256` verificable (cero PII on-chain).
- **Trazabilidad y comprobantes:** persistencia inmediata en PostgreSQL de cada recibo on-chain (`contractId`, `txHash`, `ledger`, rol firmante y sello `SHA-256`) con enlaces directos de verificación en exploradores de Stellar Testnet.
- **Experiencia Mobile-First:** landing, creación de acuerdo, vista compartible, panel de seguimiento, hitos/pagos, carga de evidencia y vista de comprobantes.

---

## Etapa 2: Automatización Operativa, Disputas y Rampa Local (P1)

**Objetivo:** Preparar pilotos controlados con usuarios reales y operación asistida en Mainnet.

- Colas asíncronas (`pg-boss`) para expiración automática de acuerdos no fondeados y recordatorios/ventanas SLA anti-*ghosting*.
- Flujo completo de disputas en interfaz y gobernanza de `disputeResolver` mediante cuenta **Multisig Stellar M-de-N** externa al servidor web.
- Plantillas adicionales de *Smart Briefs* (sonido/iluminación, producción técnica, presentaciones artísticas).
- Reconciliador periódico de estado Soroban (`getLedgerEntries`) para detectar operaciones firmadas fuera de la aplicación.
- Integración productiva de `RampPort` bajo estándar **Stellar SEP-24 / SEP-10 / SEP-12** con un anchor con cobertura bancaria `CLP` verificada en Chile.

---

## Etapa 3: Integrabilidad B2B, Smart Accounts con Passkeys y Escala (P2)

**Objetivo:** Habilitar consumo headless por plataformas externas y eliminar toda fricción de billetera para usuarios masivos.

- **API REST pública versionada (`/api/v1`) y webhooks firmados** para originar acuerdos y notificar liquidaciones hacia plataformas externas (como **CulturaGO**) manteniendo independencia total de dominio.
- **Adaptador `SmartAccountKitAdapter` (`C...` con Passkeys WebAuthn + OpenZeppelin Relayer)** sobre `WalletAuthPort`, aprovechando la compatibilidad directa Soroban ya validada en Testnet, una vez completada la auditoría del SDK y el flujo de recuperación multidispositivo.
- **Perfil portátil de reputación verificada** basado en historial real de acuerdos liquidados.
- **Directorio abierto y publicación de solicitudes de servicio** (marketplace sobre reputación comprobada) y panel multi-proveedor para productoras.
