# TRAMA

**Infraestructura operativa de contratación, verificación de cumplimiento y pagos protegidos sobre Stellar.**

TRAMA permite que personas y organizaciones formalicen órdenes de servicio, custodien fondos de forma no-custodial en dólares digitales (`USDC`), registren evidencias verificables de ejecución y liberen pagos por hitos con trazabilidad criptográfica completa, sin exigir conocimientos de blockchain al usuario final.

Su primer escenario de operación es la **industria de eventos y producción en vivo** (fotógrafos, camarógrafos, sonidistas, iluminadores, artistas, productores y staff técnico), manteniendo un núcleo agnóstico al rubro y preparado para integrarse vía API y webhooks con plataformas externas como **CulturaGO**.

---

## Propuesta de valor

1. **Órdenes de trabajo accionables (Smart Briefs):** plantillas operativas con alcance, fechas, política de cancelación e hitos claros compartibles mediante enlace directo (WhatsApp-first).
2. **Custodia programable por hitos:** fondos protegidos mediante contratos inteligentes auditados de **Trustless Work** sobre **Stellar (Soroban)** en `USDC`.
3. **Evidencia ligera sin exponer privacidad:** validación presencial mediante QR/PIN y sellado criptográfico (`SHA-256`) de entregables y respaldos tributarios, manteniendo archivos sensibles y datos personales fuera de la blockchain.
4. **Protección bilateral:** prevención de *no-show* para quien contrata y ventana de silencio positivo / escalamiento auditable contra atrasos o *ghosting* para quien presta el servicio.
5. **Historial portátil de cumplimiento:** reputación verificable respaldada por acuerdos efectivamente liquidados.

---

## Estado del proyecto

**Etapa actual:** Definición de producto, arquitectura modular, decisiones técnicas (ADRs) y roadmap priorizado previo al inicio de implementación en **Stellar Testnet**.

---

## Documentación

- [AGENTS.md](./AGENTS.md) — Guía operativa, reglas de seguridad, skills y convenciones para agentes de desarrollo.
- [docs/PRODUCT.md](./docs/PRODUCT.md) — Visión de producto, usuarios objetivo, diferenciación, máquina de estados y definición del MVP (P0/P1/P2).
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Arquitectura modular hexagonal, stack tecnológico, frontera on-chain/off-chain y seguridad.
- [docs/INTEGRATIONS.md](./docs/INTEGRATIONS.md) — Evaluación técnica de Stellar/Soroban, Trustless Work, Smart Wallets/Passkeys, Gaian y Reflector.
- [docs/DECISIONS.md](./docs/DECISIONS.md) — Registro de decisiones arquitectónicas (ADRs) e incertidumbres técnicas a validar.
- [docs/ROADMAP.md](./docs/ROADMAP.md) — Plan de construcción por fases, criterios de salida y esfuerzo estimado.
- [docs/research/PARTY-MODE.md](./docs/research/PARTY-MODE.md) — Evaluación crítica multidisciplinaria (arquitectura, protocolo, wallets, seguridad, UX, producto y negocio).

---

## Estrategia de ramas

El repositorio utiliza un flujo simple y disciplinado:

- `main`: versión estable y documentación o entregas validadas.
- `develop`: rama de integración activa del desarrollo.
- `feature/*`: ramas cortas por funcionalidad, módulo o spike técnico (ej. `feature/wallet-auth-port`, `feature/trustless-work-adapter`), integradas hacia `develop` mediante Pull Request con pruebas automatizadas en verde.

---

## Seguridad y secretos

- **Cero secretos en Git:** nunca subir archivos `.env`, claves privadas Stellar (`S...`), tokens de API ni credenciales de almacenamiento.
- **Cero PII on-chain:** nombres, documentos de identidad, contratos PDF, fotografías o datos sensibles jamás se escriben en transacciones o almacenamiento de Soroban.

---

## Fuentes oficiales de referencia

- [Stellar Developer Documentation](https://developers.stellar.org/docs)
- [JavaScript Stellar SDK (`@stellar/stellar-sdk` v16+)](https://stellar.github.io/js-stellar-sdk/)
- [Stellar Smart Wallets & Passkeys Guide](https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets)
- [OpenZeppelin Relayer for Stellar](https://developers.stellar.org/docs/tools/openzeppelin-relayer)
- [Trustless Work Documentation](https://docs.trustlesswork.com/)
- [Reflector Network Documentation](https://reflector.network/docs)
