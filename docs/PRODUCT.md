# PRODUCT.md — Visión, Flujo Operativo y Definición de MVP

## 1. Problema

En la contratación de servicios independientes y técnicos —especialmente en **eventos y producción en vivo**— ambas partes operan bajo fricciones severas:

- **Ambigüedad operativa:** acuerdos cerrados en mensajes sueltos de WhatsApp sin alcance estructurado, horarios de montaje, entregables claros ni condiciones de cancelación.
- **Riesgo financiero asimétrico:** quien contrata teme pagar un anticipo y sufrir inasistencia (*no-show*) el día del evento; quien ejecuta el trabajo sufre atrasos de pago de 30 a 90 días, recortes unilaterales o desaparición del cliente (*ghosting*) tras entregar el servicio.
- **Caos administrativo para organizadores y productoras:** coordinar entre 10 y 40 prestadores por evento con planillas manuales, transferencias dispersas, boletas pendientes y cero trazabilidad verificable de cumplimiento.

---

## 2. Propuesta de valor y diferenciación

TRAMA **no es un simple envoltorio visual sobre un contrato de escrow**. Un escrow aislado falla porque no estructura qué significa "cumplir" y pierde utilidad apenas dos partes trabajan por segunda vez.

El diferencial propio de TRAMA combina tres capas:

1. **Orden de Trabajo Operativa (*Smart Briefs*):** plantillas adaptadas a servicios reales (ej. cobertura audiovisual, técnica de sonido/iluminación, presentación artística) con hitos claros, condiciones de reserva (*kill fee*) y enlace compartible en 60 segundos por WhatsApp.
2. **Bitácora Ligera de Cumplimiento en Terreno:** check-in presencial rápido mediante código QR/PIN (tolerante a baja conectividad en recintos) y entrega post-evento de enlaces/archivos con huella criptográfica (`SHA-256`) y respaldo documental (como metadatos de Boleta de Honorarios en Chile).
3. **Historial Portátil de Cumplimiento:** registro inmutable y auditable de servicios ejecutados y liquidados a tiempo, reutilizable por el profesional frente a nuevos clientes o plataformas integradas como **CulturaGO**.

---

## 3. Usuarios objetivo

### Segmento inicial (Beachhead MVP)
- **Contratantes:** productoras independientes, agencias boutique, ciclos musicales, centros culturales y organizadores de eventos con tickets por servicio entre **USD 130 y USD 850** (~$120.000 a $800.000 CLP).
- **Prestadores:** fotógrafos, videógrafos/camarógrafos, ingenieros de sonido, iluminadores, productores de campo, DJs/artistas y staff técnico especializado.

### Segmentos posteriores (P1/P2)
- Plataformas culturales y de ticketing (ej. **CulturaGO**) que consuman TRAMA vía API/webhooks como motor embebido de contratación y liquidación.
- Fondos culturales, municipalidades e instituciones que requieran rendición auditable de hitos y arbitraje multifirma externo.

---

## 4. Evolución del flujo de usuario (De 9 pasos lineales a flujo resiliente)

La evaluación crítica de producto determinó dos ajustes esenciales sobre el flujo exploratorio inicial de 9 pasos:

1. **Entrada por Acuerdo Directo (*Bring-Your-Own-Counterparty*) antes que Marketplace abierto:** en lugar de exigir un tablón público de ofertas y postulaciones en el Día 1 (problema de liquidez en frío), el flujo P0 parte cuando cualquiera de las dos partes genera un **enlace de acuerdo directo** y lo envía por WhatsApp. Esto reduce fricción, aporta distribución orgánica y calza con futuras integraciones B2B donde el *match* ya viene resuelto.
2. **Máquina de estados con manejo de casos borde:** se incorporan vencimiento por falta de fondeo, pagos por hitos (anticipo/check-in + entrega final) y ventana SLA anti-*ghosting*.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Crear Smart Brief (link compartible)
    DRAFT --> AWAITING_FUNDING: Contraparte acepta condiciones
    DRAFT --> CANCELLED: Rechazo o retiro previo
    AWAITING_FUNDING --> EXPIRED_UNFUNDED: Vence plazo de fondeo (TTL)
    AWAITING_FUNDING --> FUNDED_ACTIVE: Depósito USDC confirmado en custodia
    FUNDED_ACTIVE --> IN_PROGRESS: Check-in QR/PIN (opcional libera Hito 1)
    FUNDED_ACTIVE --> CANCELLED: Cancelación según política pactada
    IN_PROGRESS --> EVIDENCE_SUBMITTED: Prestador sella evidencia final (SHA-256)
    EVIDENCE_SUBMITTED --> APPROVED: Contratante aprueba entregable
    EVIDENCE_SUBMITTED --> DISPUTED: Objeción fundada o escalamiento por SLA vencido
    APPROVED --> SETTLED: Liberación on-chain de fondos + recibo auditable
    DISPUTED --> SETTLED: Resolución multifirma (pago, reembolso o split)
```

---

## 5. Principios de UX Mobile-First (Cero jerga cripto)

- **Vocabulario humano:** mostrar *Fondos en Custodia*, *Dólares Digitales (USDC)*, *Comprobante de Cumplimiento* y *Código de Verificación*; ocultar términos como *XDR*, *Trustline*, *Soroban*, *Stroops* o *Gas XLM*.
- **Transparencia monetaria:** la custodia on-chain se denomina y protege en `USDC` nominales fijos; cuando se muestre equivalencia referencial en moneda local (`CLP`), indicar explícitamente la tasa y hora de referencia sin prometer paridad cambiaria garantizada.
- **Operación en recintos con mala señal:** vista previa ligera del enlace en WhatsApp, check-in por QR/PIN de bajo consumo de datos y compresión en cliente para fotografías de respaldo.

---

## 6. Definición y priorización del MVP (P0 / P1 / P2)

Se priorizan **pocas funcionalidades completas de punta a punta** sobre acumulación de integraciones parciales.

### P0 — Indispensables (MVP funcional en Stellar Testnet)
- Autenticación móvil ágil y gestión de cuentas Stellar `G...` compatibles con custodia (wallet embebida no-custodial con patrocinio de comisiones `FeeBump` + opción `Stellar Wallets Kit v2` para billeteras externas).
- Creación de **Acuerdos Directos compartibles por enlace** con 3 plantillas base de eventos y soporte de **1 a 2 hitos** (ej. Check-in / Entrega final).
- Despliegue, fondeo, aprobación y liberación de custodia en `USDC` (Stellar Testnet) integrando **Trustless Work (`multi-release`)** con pre-validación automática de trustlines.
- Registro de cumplimiento en dos modalidades: **Check-in presencial (QR/PIN)** y **Evidencia documental/enlace** en almacenamiento privado con sellado criptográfico `SHA-256`.
- Reglas operativas de expiración de acuerdo no fondeado y escalamiento auditable ante silencio del aprobador (*anti-ghosting*) o disputa.
- Vista de **Trazabilidad y Certificado de Cumplimiento**, respaldada por espejo persistente en base de datos (`chain_audit_events`) verificable contra exploradores de Stellar Testnet.

### P1 — Complementarias (Piloto controlado y preparación B2B)
- Cotización referencial en tiempo real `USD/CLP` al crear acuerdos mediante adaptador de lectura (`Reflector SEP-40` + caché con control de frescura).
- Integración de rampa fiat local en Chile/LatAm mediante estándar **Stellar SEP-24 / SEP-10 / SEP-12** con un anchor regulado con soporte bancario local verificado.
- **API REST versionada (`/api/v1`) y webhooks firmados** para que plataformas externas como **CulturaGO** originen acuerdos y reciban eventos de cumplimiento/liquidación.
- Perfil portátil del prestador con métricas verificadas de acuerdos cumplidos.
- Reconciliador periódico de estado de contratos Soroban (`getLedgerEntries`) para detectar cambios firmados fuera de la aplicación.

### P2 — Evolución futura
- Migración/adición de **Smart Accounts con Passkeys (`C...`)** vía `smart-account-kit` (OpenZeppelin) + `OpenZeppelin Relayer`, sujeta a validación completa con Trustless Work v2 o invocación directa al contrato auditado.
- Solicitudes públicas de servicio y directorio abierto filtrado por reputación verificada (pasos 1 y 2 de descubrimiento de marketplace).
- Panel B2B para productoras (gestión de cuadrillas múltiples por evento y exportación contable).
- Arbitraje institucional multifirma externo para fondos públicos y licitaciones culturales.
