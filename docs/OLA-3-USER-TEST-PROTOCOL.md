# TRAMA Full Orbit — Protocolo Breve de Validación Humana Independiente (`v0.3.5-full-orbit` · Decisión D6)

Este protocolo prepara y separa explícitamente **tres recorridos cortos de validación humana**, evitando mezclar evaluadores de hackatón, conocedores del ecosistema Stellar y personas sin ningún conocimiento de Web3:

1. **Categoría E1 — Evaluador de Hackatón (Demo Guiada aislada de 3 roles, 3 minutos):** Sin crear cuenta ni instalar extensiones.
2. **Categoría E2 — Evaluador Independiente con Conocimiento de Stellar (Protocolo Danilo, 5–6 minutos):** Contraste directo frente a la exploración informal de `v0.2.0-testnet`, donde la propuesta de valor fue clara pero la exigencia previa de wallet Web3 impidió completar el flujo del fotógrafo.
3. **Categoría E3 — Persona Independiente Sin Experiencia Web3 (Cero cripto / cero wallets, 5–7 minutos):** Evalúa TRAMA en **Modo Simple** predeterminado como herramienta cotidiana de acuerdos y pagos protegidos por hitos.

> **Regla estricta de integridad:** Jamás registrar resultados estimados ni mezclar las pruebas manuales internas del desarrollador (documentadas en [`docs/OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md`](./OLA-4-PHYSICAL-WEBAUTHN-AND-HUMAN-TESTS.md) sobre computador Windows y dispositivo Android, contrato `CALI3DU7UIFVU5QQYNLYYHJABJBVR5JQ5SOYIGM7EIM2DLIWF32K7RRF`) con sesiones de participantes externos independientes.

---

## 1. Recorrido Breve para Danilo — Evaluador con Conocimiento del Ecosistema Stellar (`Categoría E2` · 5–6 min)

**Objetivo específico:** Comprobar sin asistencia si el flujo del fotógrafo que no pudo completarse en `v0.2.0-testnet` ahora se completa de principio a fin sin fricción de wallet/XLM, y evaluar su percepción técnica al alternar a `Auditoría · Web3` (`Modo Avanzado`).

### Guion para compartir a Danilo (sin instrucciones técnicas previas)
> *"Hola Danilo, evolucionamos TRAMA a partir de tu exploración anterior. ¿Podrías entrar a `https://trama-full-orbit.vercel.app/` e intentar nuevamente crear una propuesta como fotógrafo, aceptarla como cliente desde una segunda sesión o teléfono, completar los dos hitos y descargar el comprobante final? Si después quieres inspeccionar lo que ocurre por debajo en Stellar, puedes activar la vista `Auditoría · Web3` arriba."*

### Pasos observados (sin intervenir salvo bloqueo total)
1. **Inicio como Fotógrafo (`/nuevo?role=provider`):** Selecciona **Fotografía de eventos**, revisa los 2 hitos (`40%` llegada presencial + `60%` entrega digital) y crea la propuesta autenticándose con Passkey en su dispositivo (`0 XLM`, sin instalar extensiones).
2. **Invitación y aceptación como Contratante (2ª sesión / móvil):** Abre el enlace copiado y acepta con Passkey (o con su wallet Stellar `G...` si prefiere probar interoperabilidad `C↔G`).
3. **Fondeo protegido:** Obtiene `USDC` de práctica en 1 clic y deposita en custodia revisando el resumen previo (`0.3%` Trustless Work, `0%` TRAMA, red cubierta por TRAMA).
4. **Hito 1 (Llegada presencial) + Pago 1:** Revela el PIN de 6 dígitos como contratante, lo ingresa como fotógrafo y libera el primer pago en **1 sola firma**.
5. **Hito 2 (Entrega digital) + Pago final + Certificado:** Registra un enlace HTTPS de entrega, libera el saldo final, abre el **Comprobante digital (`PDF / JSON`)** y alterna opcionalmente a **`Auditoría · Web3`** (`Trustless Work Viewer` / `Stellar Expert`).

### Preguntas breves al finalizar (2 minutos)
1. *Respecto de la primera versión que probaste, ¿dónde sentiste la principal diferencia al completar el flujo del fotógrafo?*
2. *¿Hubo algún paso, texto o confirmación donde dudaras qué hacer o quién tenía el turno?*
3. *Al activar `Auditoría · Web3`, ¿la integración con Passkeys, Smart Accounts y Trustless Work V2 te transmite confianza técnica?*

---

## 2. Recorrido Breve para Persona Sin Experiencia Web3 (`Categoría E3` · 5–7 min)

**Perfil requerido:** Persona que contrata u ofrece servicios independientes (fotografía, diseño, producción, servicios técnicos) y **no utiliza criptomonedas ni conoce Stellar, wallets, escrow o hashes**.  
**Condición:** Mantener **`Modo Simple`** predeterminado durante todo el recorrido. No mencionar palabras como *blockchain*, *wallet*, *smart contract* ni *Testnet* al presentarle la tarea.

### Escenario cotidiano planteado al participante
> *"Imagina que eres fotógrafo/a para un evento (o que vas a contratar a uno). Entra a `https://trama-full-orbit.vercel.app/` y revisa en voz alta qué entiendes que hace esta página. Luego crea una propuesta de fotografía y simulemos con este segundo dispositivo que tu cliente la acepta, protege el pago y te paga al cumplir las dos etapas."*

### Métricas concretas a observar y anotar
1. **Prueba de los primeros 10 segundos en portada:** ¿Explica con sus propias palabras qué problema resuelve TRAMA y elige por sí solo/a cómo empezar?
2. **Registro con el dispositivo (Passkey):** ¿Comprende cómo crear su acceso sin contraseñas ni extensiones?
3. **Claridad financiera:** Antes de confirmar el depósito y el pago, ¿entiende cuánto dinero queda protegido, cuánto recibirá neto el prestador (`0.3%` comisión) y que liberar un pago es inmediato?
4. **Claridad de turnos y estados:** ¿Identifica sin ayuda cuándo le toca actuar al cliente y cuándo al fotógrafo, y diferencia *dinero protegido* de *dinero pagado*?
5. **Cierre:** ¿Logra abrir/guardar el **Comprobante digital (`PDF`)** y siente que le serviría como respaldo real con un cliente?

---

## 3. Recorrido Rápido para Jurado Internacional (`Categoría E1` · 3 min)

Documentado paso a paso en inglés en [`docs/EVALUATION-GUIDE-3-MIN.md`](./EVALUATION-GUIDE-3-MIN.md): **Demo Guiada de 3 roles (`Client · Provider · Arbitrator`)** sobre Stellar Testnet real + alternancia en 1 clic entre **`Simple`** y **`Audit · Web3`** (`?view=advanced`).

---

## 4. Registro Auditado de Sesiones Humanas Independientes

*(Completar únicamente con observaciones reales tras ejecutar cada sesión; jamás inventar datos).*

| Categoría | Participante / Perfil | Fecha y Dispositivos | ¿Completó el ciclo sin asistencia? | Tiempo total | Comprensión financiera y de turnos | Fricciones reales detectadas y cita textual |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **`E2` (Ecosistema Stellar)** | Danilo *(exploró previamente `v0.2.0-testnet`)* | *Pendiente de sesión sobre `v0.3.5`* | *Pendiente* | — | *Pendiente* | *Baseline `v0.2.0-testnet`: entendió la propuesta al instante, pero no completó el flujo del fotógrafo cuando exigía wallet previa.* |
| **`E3` (Persona No-Web3)** | *Participante externo sin experiencia cripto* | *Pendiente de sesión* | *Pendiente* | — | *Pendiente* | *Registrar observaciones literales en Modo Simple.* |
