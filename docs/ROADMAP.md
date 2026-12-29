# ROADMAP.md — Plan de Evolución por Etapas y Gobernanza Comercial de Arbitraje

El roadmap de **TRAMA** prioriza entregar capacidades completas, auditables y sostenibles sobre **Stellar**, separando claramente lo verificado hoy en **Stellar Testnet (`v0.3.5-full-orbit`)** de las decisiones operativas, jurídicas y comerciales requeridas antes de operar con dinero real en **Stellar Mainnet**.

---

## Etapa 1 (Congelada e Intacta — `v0.2.0-testnet`): Núcleo Funcional Híbrido con Wallets Clásicas

- **Acuerdos directos de 2 hitos en `USDC` (`SAC SEP-41`)** con referencia `CLP` vía **Reflector (`SEP-40`)**, check-in `PIN/QR` cifrado (`AES-256-GCM`), sellos `SHA-256` sin PII on-chain, firma cliente vía **Stellar Wallets Kit v2** (`G...`) e integración híbrida con `@trustless-work/escrow-js` sobre **Trustless Work Multi-Release V2 (Beta Testnet)**.

---

## Etapa 2 (Completada — `v0.3.5-full-orbit` en Stellar Testnet): Experiencia User-First, Divulgación Progresiva, Smart Accounts y Motor Multisectorial

- **Onboarding sin fricción Web3 (`Passkeys` + OpenZeppelin Smart Accounts `C...`):** WebAuthn `secp256r1` nativo, **Safe Lazy Deploy** (`0` transacciones al registrarse), recuperación multidispositivo, Passkey de respaldo (`ContextRule 1+`), revocación on-chain y verificación directa contra Soroban RPC (`getLedgerEntries`).
- **Patrocinio de gas (`0 XLM` para el usuario) y protección económica `Pool A/B/C`:** Integración con **OpenZeppelin Relayer Channels**, failover determinístico `FeeBump`, despliegue en 1 transacción vía **Factory oficial TW V2**, aprobación y liberación en 1 firma (`approve_and_release_milestones`) y reserva protegida `Pool C` (*Never-Strand-Funded-Escrow*).
- **Motor multisectorial internacional y Demo Guiada de 3 roles (`BUG-FO-001`):**
  - **6 Smart Brief Templates** sobre un único motor de `2..5` hitos (Fotografía de eventos, Desarrollo de software, Servicios técnicos y domiciliarios, Producción audiovisual, Fabricación personalizada y Alcance abierto), originación bidireccional, prórrogas bilaterales off-chain y cancelación segura pre-fondeo.
  - **Internacionalización `ES/EN`** completa y **8 monedas referenciales en vivo** vía **Reflector (`SEP-40`)** (`CLP, USD, EUR, ARS, BRL, MXN, COP, PEN`), más `KoyweRampAdapter` desacoplado detrás de `RampPort`.
  - **Demo Guiada aislada por sesión con 3 roles (`Contratante`, `Prestador` y `Árbitro`)** exclusivamente con fines demostrativos sobre Stellar Testnet (`0%` comisión propia de TRAMA), permitiendo experimentar devolución total, pago total y distribución parcial verificables on-chain mediante `resolve_dispute`.

---

## Etapa 3 (Roadmap Comercial Post-Full Orbit): Modelo de Resolución de Conflictos y Operación en Mainnet

### 3.1 Posicionamiento Estratégico: TRAMA como Infraestructura No Custodial (No Árbitro Universal)

La incorporación del tercer rol de **Árbitro** en la **Demo Guiada** tiene **exclusivamente fines demostrativos en Stellar Testnet** para que evaluadores y usuarios comprendan el ciclo completo del contrato oficial **Trustless Work Multi-Release V2**.

**Ello no implica que TRAMA vaya a asumir el arbitraje de todos los acuerdos entre usuarios reales.** TRAMA conserva su posicionamiento como **infraestructura tecnológica no custodial** para estructurar acuerdos, verificar evidencias y ejecutar pagos protegidos por hitos; **Trustless Work** aporta las primitivas contractuales Soroban (`dispute_milestones` y `resolve_dispute`), mientras que la responsabilidad sustantiva de determinar una resolución recae en el tercero o entidad designada como `dispute_resolver`.

> **Distinción técnica vs. jurídica obligatoria:** El rol técnico `dispute_resolver` en el contrato inteligente Trustless Work habilita criptográficamente la firma de `resolve_dispute` en Soroban, pero **no equivale automáticamente a la figura jurídica de un juez árbitro o arbitraje formal** regulado por leyes procesales nacionales. Su encuadre contractual (mediación vinculante, determinación por tercero experto o cláusula arbitral institucional), jurisdicción y términos de servicio deberán validarse legalmente antes de habilitar operación comercial en Mainnet.

### 3.2 Tres Modalidades Contempladas para Arbitraje en Producción Comercial

*(En evaluación estratégica junto con aprendizajes y recomendaciones del equipo de Trustless Work; no se implementa todavía red comercial de árbitros, marketplace arbitral ni cobro de honorarios de mediación en `v0.3.0-full-orbit`).*

#### Modalidad A — Tercero de Confianza Designado por las Partes
- Una persona independiente elegida de común acuerdo por contratante y prestador al estructurar el Smart Brief.
- **Requisito previo al fondeo:** Debe aceptar expresamente su designación y responsabilidad (verificando su cuenta `G...` o `C...`) **antes** de que el contratante deposite fondos en custodia.

#### Modalidad B — Árbitro Institucional (B2B / Comunidades / Plataformas)
- Una organización responsable de resolver controversias dentro de su propio ecosistema operativo utilizando TRAMA como infraestructura subyacente y conservando sus propios reglamentos internos:
  - Festivales, productoras y organizaciones culturales (ej. integraciones tipo CulturaGO).
  - Cooperativas, colegios o asociaciones gremiales y comunidades profesionales.
  - Marketplaces verticales y plataformas de contratación de servicios.

#### Modalidad C — Red Futura de Profesionales Independientes Especializados
- Especialistas externos acreditados con criterio técnico según el vertical del acuerdo (fotografía y producción audiovisual, ingeniería de software, servicios técnicos domiciliarios, fabricación personalizada, consultoría).
- Podrá contemplar en el futuro una tarifa transparente por intervención efectiva en disputa, independiente tanto de las comisiones de red/protocolo blockchain como de una eventual comisión comercial de plataforma de TRAMA.

### 3.3 Once Principios Rectores de Resolución de Conflictos para Operación Comercial

1. **Negociación directa primero:** Privilegiar siempre la comunicación temprana, prórrogas bilaterales consensuadas y acuerdos directos entre las partes antes de escalar a una disputa on-chain.
2. **Identificación y aceptación expresa previa al fondeo:** Identificar con claridad quién ejercerá como `dispute_resolver` y exigir su aceptación verificada antes de comprometer fondos en el contrato.
3. **Transparencia previa de responsabilidades y costos:** Informar antes de financiar el acuerdo el alcance de autoridad del árbitro, plazos estimados de respuesta y cualquier costo aplicable en caso de controversia.
4. **Contingencia operativa ante fallos del árbitro:** Diseñar esquemas resilientes (como cuentas **Multisig Stellar M-de-N** o sustitución institucional preacordada) frente a indisponibilidad, pérdida de credenciales, conflicto de interés sobreviniente, renuncia o incumplimiento de SLA de respuesta.
5. **Alineación estricta con capacidades reales de Trustless Work:** Verificar qué mecanismos de rotación, multisig o recuperación soporta efectivamente cada versión auditada del contrato oficial Trustless Work antes de ofrecerlos comercialmente.
6. **Cero promesas falsas de reembolso automático:** Nunca prometer devoluciones automáticas por simple vencimiento de plazo cuando el contrato inteligente no las ejecuta por sí solo.
7. **Cero custodia adicional:** Jamás introducir cuentas intermediarias custodiales de TRAMA sobre fondos de usuarios reales.
8. **Sin autoridad unilateral universal de TRAMA:** No otorgar a TRAMA poder unilateral para redistribuir fondos de todos los acuerdos de usuarios.
9. **IA únicamente como asistente consultivo de evidencias (etapa futura):** Evaluar asistentes de inteligencia artificial para organizar cronologías, comparar entregables contra el alcance pactado y resumir evidencias verificadas (`SHA-256` / `PIN-QR`) en apoyo al árbitro humano.
10. **Prohibición absoluta de arbitraje autónomo por IA:** Ningún modelo de IA tendrá jamás llaves privadas, autoridad vinculante ni capacidad autónoma para firmar `resolve_dispute` o mover fondos.
11. **Sostenibilidad legal y operacional:** Validar términos de servicio, límites de responsabilidad civil, cumplimiento regulatorio por país, costos operacionales y modelo de tarifas antes del lanzamiento comercial en Mainnet, incorporando además la experiencia operativa del ecosistema Trustless Work.

---

## Etapa 4: Rampas Fiduciarias Productivas, Automatización de TTL e Integrabilidad B2B

- Activación de **Koywe Crypto API** detrás de `RampPort` (`CLP, ARS, BRL, MXN, COP, PEN ↔ USDC Stellar`) tras validación en Sandbox y conciliación con Smart Accounts `C...` (manteniendo Gaian como alternativa futura).
- Servicio automatizado de monitoreo y extensión de **TTL Soroban** (`Pool C`) para acuerdos comerciales de larga duración (`> 30–90 días`).
- **API REST versionada (`/api/v1`) y webhooks firmados** para consumo headless por plataformas externas y pasaporte portátil de reputación verificada.
