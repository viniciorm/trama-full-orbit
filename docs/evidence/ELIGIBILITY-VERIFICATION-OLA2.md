# Verificación de elegibilidad — Repositorio independiente `viniciorm/trama-full-orbit`

**Fecha:** 22 de diciembre de 2026
**Estado:** ⚠️ **Ambigüedad no resuelta — publicación del repositorio independiente en pausa hasta confirmación del equipo.**

La separación técnica (repositorio, Vercel, Neon, llaves y relayer independientes) no sustituye la verificación de elegibilidad. Esta sección registra con exactitud qué pudo y qué no pudo verificarse.

---

## 1. Stellar Hacks: Full Orbit (DoraHacks)

| Afirmación usada en informes anteriores | Fuente exacta | Nivel de verificación |
|---|---|---|
| Fechas: inicio `2026-12-10T16:00:00Z`, cierre `2026-12-29T20:00:00Z` | Metadatos JSON-LD (`schema.org/Event`) servidos por `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail` (descargados sin CAPTCHA en una ocasión) | **Verificado en fuente oficial** |
| Organizador: Stellar Development Foundation | Mismo JSON-LD oficial | **Verificado en fuente oficial** |
| *«Only work done during the submission period is scored. Your repository as it stood at the deadline is what gets judged.»* y criterios (Working Product 30, Innovation 25, Market Fit 25, Code Quality 20) | Citado en la sesión Party-mode anterior a partir de resultados de búsqueda que referencian la página de DoraHacks y el agregador `hackathonradar.com` | **No verificado textualmente en la página oficial** (ver limitación) |
| «Se permite evolucionar código propio declarando baseline y delta en el README» | Resúmenes de motores de búsqueda sobre reglas genéricas de hackatones SDF en DoraHacks | **No verificado para Full Orbit**. Es una inferencia razonable, no una cláusula confirmada |

**Limitación:** las páginas `.../detail` y `.../rules` de DoraHacks responden actualmente con una verificación anti-bot (CAPTCHA «Human Verification»). Por política, no se intentó resolver ni eludir esa verificación. La lectura literal de las bases debe hacerla una persona del equipo desde su navegador.

## 2. Build Your Bridge — Stellar Chile

| Punto solicitado | Resultado de la búsqueda |
|---|---|
| Desarrollo posterior a la entrega | No se encontró texto oficial de bases. Fuentes secundarias (Lumenloop, Luma) indican período de construcción 8–20 dic y que se evalúa el repositorio/demo entregados |
| Participación del mismo proyecto en otra hackatón | No se encontró cláusula oficial (ni permisiva ni restrictiva) |
| Reutilización de código propio | No se encontró cláusula oficial |
| Publicación de una evolución en repositorio independiente | No se encontró cláusula oficial |

## 3. Conclusión y decisión requerida

No existe una restricción **conocida**, pero sí una **ambigüedad relevante**: ninguna de las dos bases pudo leerse textualmente. Conforme a la instrucción recibida, **no se creó ni publicó `viniciorm/trama-full-orbit`** y no se hizo ningún `push`.

Acciones sugeridas antes de publicar:

1. Abrir en tu navegador `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail` (pestañas *Detail* y *Rules*) y confirmar el texto sobre trabajo previo y período de desarrollo.
2. Consultar por escrito a la organización de Stellar Chile / Rise In si publicar una evolución en un repositorio independiente durante la evaluación afecta la postulación (el repositorio y despliegue entregados permanecen congelados).
3. Con ambas confirmaciones, autorizar la creación del repositorio. El procedimiento preparado conserva la historia Git completa (incluido el baseline `v0.2.0-testnet` / `2fd3b0c36858a22abc80e44d21d60acb4938aeec`) y no reescribe procedencia.

## 4. Auditoría previa a la publicación (ya ejecutada)

- `git log -p --all` sin coincidencias de claves secretas Stellar (`S...` de 56 caracteres), tokens `ghp_`, `sk_live_` ni cadenas de conexión PostgreSQL de proveedores cloud.
- Nunca se versionaron `.env`, `.env.local`, `*.pem` ni `*.key`; `.env`, `.env.local` y `.stellar/` están en `.gitignore`.
- Las llaves Testnet del E2E local de Ola 2 se generaron fuera del repositorio (directorio de trabajo del agente).
