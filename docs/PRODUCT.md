# PRODUCT.md — Visión User-First, Segmentos y Alcance (`v0.3.6-full-orbit`)

## 1. Posicionamiento y Principio de Diseño

- **Posicionamiento:** *TRAMA — Trust in Every Milestone. · Tu trabajo vale. Tu dinero también. / Your work matters. So does your money.*
- **Comunicación de marca:** *Construimos confianza entre quienes trabajan juntos. / Building trust between people who work together.* (**Built on Stellar. Designed for everyone.**) La tecnología de Stellar permite proteger pagos, verificar evidencias y gestionar acuerdos de manera transparente, sin complicar la experiencia de las personas (**Modo Simple** predeterminado en lenguaje cotidiano y **Modo Avanzado `Auditoría · Web3`** opcional / `?view=advanced`).

---

## 2. Problema y Segmentos Prioritarios (*Market Fit*)

En la contratación directa de servicios independientes (`USD 100 – USD 2,500`), contratar por chat y transferencia bancaria expone al cliente al riesgo de anticipos sin respaldo y al profesional a esperas de 30–90 días o impagos, mientras que los marketplaces cerrados cobran `10%–20%` incluso cuando ambas partes ya se conocen (*Bring-Your-Own-Counterparty*).

### Segmentos Iniciales Priorizados
1. **Fotografía de eventos, producción audiovisual y servicios culturales (Beachhead principal):** Fotógrafos, videógrafos, sonidistas, iluminadores, productoras independientes, festivales y espacios culturales.
2. **Profesionales independientes y servicios técnicos:** Desarrolladores de software freelance, diseñadores, técnicos domiciliarios y talleres de fabricación a pedido.
3. **Potencial integración futura en ecosistemas externos (Caso de uso futuro):** Consumo futuro vía API/webhooks como motor de acuerdos y pagos por hitos para plataformas culturales como **CulturaGO** *(caso potencial de integración futura; no constituye una integración operativa en `v0.3.6-full-orbit`)*.

### Hipótesis de Piloto (90 días) y Modelo Económico
- En `v0.3.6-full-orbit` (Stellar Testnet), TRAMA aplica **`0%` de comisión propia** (únicamente opera el `0.3%` oficial del protocolo Trustless Work).
- **Hipótesis pendientes de validación comercial y legal:** Un piloto cerrado de 90 días con 15–25 productoras y profesionales creativos en Chile/LatAm y una eventual comisión transaccional de **`0.75% – 1.50%`** por acuerdo liquidado (especialmente competitiva en contratación transfronteriza con retención de `USDC`, eventos presenciales de alto riesgo `> USD 100–150` con piso mínimo de patrocinio en Mainnet, o planes B2B multi-cuadrilla para productoras), suficiente para absorber el patrocinio Soroban modelado en Mainnet (`~\$0.0041–\$0.0056 USD` por acuerdo de 2 hitos @ `\$0.30/XLM`) manteniendo separados los costos de conversión fiduciaria de Koywe y planes comerciales de Relayer.

---

## 3. Capacidades Operativas en `v0.3.6-full-orbit` (Stellar Testnet)

1. **Acceso y Operación User-First con Passkeys (`C...`) + Interoperabilidad `G...`:** WebAuthn `secp256r1`, Safe Lazy Deploy (`0` TXs al registrarse), reconexión en un único prompt WebAuthn (incluso con almacenamiento local vacío) conservando `verifyWalletBirth` y verificación viva de `ContextRule`, copia accesible de dirección en 1 clic, Passkey de respaldo, revocación on-chain y soporte completo `C↔C`, `C↔G`, `G↔C` y `G↔G` (`Stellar Wallets Kit v2`).
2. **Autorizaciones de Menor Fricción y Máxima Claridad Financiera (`v0.3.6`):** Eliminación de modales `0 USDC` redundantes previos a pasos probatorios (`milestone_checkin` y `milestone_evidence`, `-33%` de modales medidos en Demo Guiada) conservando el `100%` de firmas criptográficas `require_auth()`; visualización explícita del monto protegido afectado al abrir disputas; y transferencias salientes patrocinadas de `USDC` sin `XLM` tanto para prestadores como para saldo sobrante del contratante, protegidas por pre-verificación de elegibilidad (`0` prompts desperdiciados) y resumen financiero obligatorio previo a firmar.
3. **Motor Reutilizable de 6 Plantillas Smart Brief (`2..5` hitos):** Fotografía de Eventos (`40/60`), Desarrollo de Software (`30/40/30`), Servicios Técnicos (`25/50/25`), Producción Audiovisual (`35/35/30`), Fabricación Personalizada (`40/35/25`) y Acuerdo Personalizado (`100%` exacto), con originación bidireccional, árbitros externos opcionales (`C...` o `G...`) y prórrogas bilaterales off-chain.
4. **Demo Guiada Aislada de 3 Roles (`Contratante · Prestador · Árbitro`):** Permite a cualquier evaluador experimentar en 3 minutos sobre Stellar Testnet real aceptación, fondeo, check-in `PIN/QR`, evidencia `SHA-256`, liberación en 1 firma y resolución arbitral (`100%` reembolso, `100%` pago o división parcial).
5. **Internacionalización `ES/EN` y 8 Divisas Referenciales (`Reflector SEP-40`):** Selección independiente de idioma y moneda informativa (`CLP, USD, EUR, ARS, BRL, MXN, COP, PEN`) con liquidación estricta en `USDC`.
6. **Comprobante Digital de Cumplimiento y Liquidación (`PDF / JSON`):** Exportable sin PII tanto para pagos parciales como para acuerdos liquidados o resueltos mediante arbitraje, con enlaces directos a **Stellar Expert** y **Trustless Work Viewer**.

---

## 4. Evolución Post-Full Orbit (Registrada en Roadmap, No Implementada en `v0.3.6`)

La siguiente etapa evoluciona la Smart Account hacia una experiencia completa de **cuenta digital cotidiana** (renombrar *«Retirar USDC»* a *«Enviar USDC»*, recepción mediante dirección + QR, reutilización de saldos disponibles para nuevos acuerdos e historial de movimientos), reducción segura de firmas repetitivas mediante sesiones autenticadas y evaluación de autorizaciones agrupadas / *Session Keys* acotadas, activación futura de **Koywe** y pilotos con usuarios independientes rumbo a **Stellar Mainnet** (véase [`docs/ROADMAP.md`](./ROADMAP.md)).
