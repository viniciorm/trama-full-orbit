# ROADMAP.md — Plan de Evolución por Etapas (`v0.2.0-testnet`)

El roadmap prioriza entregar primero un **núcleo funcional completo, público y verificable en Stellar Testnet** con mínima complejidad accidental, desplazando infraestructura avanzada a etapas posteriores sin perder la visión de producto.

---

## Etapa 1 (Completada — `v0.2.0-testnet`): Núcleo Funcional Híbrido y Demo Pública en Stellar Testnet

**Objetivo:** Demostrar de extremo a extremo, entre dos sesiones independientes y con `USDC` real de Stellar Testnet, la contratación, custodia por dos hitos, verificación de cumplimiento y pago de un servicio profesional (escenario: **fotógrafo de eventos**), disponible públicamente en https://trama-stellar.vercel.app/.

### Alcance implementado y verificado
- **Acuerdos Directos compartibles por enlace:** creación del acuerdo en `USDC` con 2 hitos diferenciados, referencia visual `CLP` de solo lectura vía **Reflector (`SEP-40`)** y aceptación por la contraparte desde una sesión independiente.
- **Wallets no-custodiales vía `WalletAuthPort`:** integración con **`Stellar Wallets Kit v2`** (cuentas `G...`) y asistente transparente de preparación en Testnet (activación Friendbot, trustline `USDC` y obtención de `USDC` de prueba vía DEX Testnet firmada por el propio usuario).
- **Custodia híbrida oficial con Trustless Work Multi-Release V2 (Beta Testnet):** ruta principal en servidor con **`@trustless-work/escrow-js`** (`X-TW-Platform: trama`, atribución en BackOffice `scope: mine` y destinatario oficial del `0.3%` del protocolo), aprobación y liberación combinada en **una sola firma** (`approveAndReleaseMilestones`), verificación independiente en Soroban RPC, XDR Firewall y protección contra pagos duplicados ante lag del indexador.
- **Verificación de cumplimiento en 2 etapas con cero PII on-chain:**
  - *Hito 1:* Check-in presencial mediante código PIN / QR cifrado en reposo (`AES-256-GCM`).
  - *Hito 2:* Registro de entrega fotográfica con metadatos y huella criptográfica `SHA-256` verificable.
- **Trazabilidad permanente y despliegue público dual:** persistencia inmediata en PostgreSQL (Neon + Drizzle ORM) de cada recibo on-chain (`contractId`, `txHash`, `ledger`, rol firmante y sello `SHA-256`), enlaces directos a **Trustless Work Escrow Viewer** y **Stellar Expert**, **Experiencia A** de solo lectura sin wallet y **Experiencia B** interactiva en vivo.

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
