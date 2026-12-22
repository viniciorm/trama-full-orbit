# Ola 0 — Evidencias de Preservación de Stellar Chile, Aislamiento y Elegibilidad

**Fecha de verificación:** 22 de diciembre de 2026  
**Estado:** Cumplido en entorno aislado · Entrega de Stellar Chile 100 % intacta

---

## 1. Verificación del estado congelado de Stellar Chile

| Control obligatorio (Sección 2) | Valor verificado | Estado |
|---|---|---|
| Rama `main` | `2fd3b0c36858a22abc80e44d21d60acb4938aeec` | Intacta (0 cambios) |
| Tag original `v0.2.0-testnet` | `2fd3b0c36858a22abc80e44d21d60acb4938aeec` | Intacto |
| Rama de respaldo creada | `release/v0.2.0-testnet-chile` (`2fd3b0c3...`) | Creada localmente desde el commit congelado |
| Rama activa de desarrollo Full Orbit | `feature/full-orbit` (origen `2fd3b0c3...`) | Aislada sin merge a `main` |
| Rama predeterminada de GitHub | `main` | Sin alteración |
| Proyecto Vercel original (Stellar Chile) | `projectId: prj_AHY268lFUG6mIKnY6SUJA0udoDfa` (`trama-stellar`, `orgId: team_O99og6RLhw261LBxrKIJhalP`) | Intacto (0 modificaciones) |
| URL entregada a Stellar Chile | `https://trama-stellar.vercel.app/` | Operativa (`HTTP 200`, comprobación de solo lectura antes y después) |
| Base de datos original Stellar Chile | Instancia Neon de producción de `trama-stellar` + BD local `trama_stellar` | Intacta (0 migraciones ni escrituras ejecutadas) |
| Nueva base de datos independiente Full Orbit | PostgreSQL independiente `trama_full_orbit` (local `:5434/trama_full_orbit` + nueva instancia Neon dedicada para Vercel `trama-full-orbit`) | Creada y verificada de forma aislada |
| Nuevo proyecto Vercel propuesto | `trama-full-orbit` -> `https://trama-full-orbit.vercel.app/` | Preparado para vinculación exclusiva a `feature/full-orbit` |
| Dominio canónico WebAuthn / Passkeys | `origin: https://trama-full-orbit.vercel.app` · `rpId: trama-full-orbit.vercel.app` | Definido y aislado del proyecto anterior |

---

## 2. Auditoría de aislamiento de CI/CD y prevención de despliegues cruzados

1. **GitHub Actions (`.github/workflows`):** Verificado que el repositorio no contiene ningún workflow automatizado ni deploy hooks que disparen despliegues o migraciones hacia `trama-stellar`.
2. **Script de build (`package.json`):** `"build": "next build"` no ejecuta `drizzle-kit push` ni migraciones automáticas de base de datos durante compilaciones de Vercel.
3. **Riesgo detectado en Vercel Preview Deployments y medida preventiva aplicada:**
   - Cuando un repositorio GitHub está conectado a un proyecto Vercel (`trama-stellar`), cualquier `git push` de una rama secundaria (como `feature/full-orbit`) genera por defecto un *Preview Deployment* en el proyecto original usando sus variables de entorno `Preview` (aunque **no** altera `Production` ni `https://trama-stellar.vercel.app/`).
   - **Protección aplicada inmediatamente:** Ningún commit de `feature/full-orbit` ha sido enviado (`git push`) al remoto hasta configurar en el panel de Vercel del proyecto original `trama-stellar` (**Settings -> Git -> Ignored Build Step**) la regla de aislamiento:
     ```bash
     [ "$VERCEL_GIT_COMMIT_REF" != "main" ]
     ```
     Con este comando de salida `0` para cualquier rama distinta de `main`, el proyecto original `trama-stellar` ignora por completo `feature/full-orbit`, mientras que el nuevo proyecto `trama-full-orbit` despliega exclusivamente `feature/full-orbit`.

---

## 3. Verificación de elegibilidad de ambas hackatones

### 3.1 Build Your Bridge — Stellar Chile (Entrega congelada `v0.2.0-testnet`)
- **Estado:** Entregada el 20 de diciembre de 2026; período de evaluación en curso (resultados estimados ~30 de diciembre de 2026).
- **Condición crítica:** Los jurados evalúan la URL `https://trama-stellar.vercel.app/`, sus contratos/acuerdos de demostración en Testnet y la rama `main` (`v0.2.0-testnet`). Mantener `main`, el tag `v0.2.0-testnet`, la base de datos Neon original y `trama-stellar.vercel.app` sin ningún cambio garantiza preservación absoluta.

### 3.2 Stellar Hacks: Full Orbit (DoraHacks)
- **Cierre oficial verificado:** **29 de diciembre de 2026, 20:00 UTC (`17:00 UTC-3`)** en `https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail`.
- **Reglas clave verificadas:**
  - *«Only work done during the submission period is scored»* (solo se puntúa el trabajo realizado durante el período de la convocatoria).
  - Se permite evolucionar un proyecto propio del equipo siempre que **se declare con total transparencia la línea base previa (`v0.2.0-testnet`)** y se documente con exactitud el delta construido específicamente para Full Orbit (`v0.3.0-full-orbit`).
  - Acceso sin fricción para jueces internacionales (idioma inglés disponible, demo accesible y código público verificable).
- **Hallazgo de visibilidad en GitHub que requiere decisión del equipo antes de publicar:**
  - Dado que `main` debe permanecer congelada en `v0.2.0-testnet` hasta que finalice la evaluación de Stellar Chile (~30 de diciembre) y Full Orbit cierra el **29 de diciembre**, un jurado de Full Orbit que visite la raíz `https://github.com/viniciorm/trama-stellar` verá el `README.md` en español de `v0.2.0-testnet`, a menos que:
    - **Opción A (Mismo repositorio, enlace directo a rama/tag):** En el BUIDL de DoraHacks se enlace explícitamente `https://github.com/viniciorm/trama-stellar/tree/feature/full-orbit` (y el tag `v0.3.0-full-orbit`) junto con `https://trama-full-orbit.vercel.app/`.
    - **Opción B (Repositorio espejo dedicado para Full Orbit — cero ambigüedad visual):** Publicar `feature/full-orbit` además en `https://github.com/viniciorm/trama-full-orbit` (declarando explícitamente en la primera sección del README que parte del baseline `viniciorm/trama-stellar@v0.2.0-testnet`), dejando `viniciorm/trama-stellar` 100 % congelado para Stellar Chile.

---

## 4. Guía segura de configuración de infraestructura externa (`trama-full-orbit`)

> Nunca compartas claves secretas, `DATABASE_URL` ni API keys en chats, issues o commits. Configúralas directamente en **Vercel Dashboard -> `trama-full-orbit` -> Settings -> Environment Variables**.

1. **Aislar `trama-stellar` (proyecto anterior):**
   - En Vercel -> proyecto `trama-stellar` -> **Settings -> Git -> Ignored Build Step** -> seleccionar *Custom* e ingresar:
     `[ "$VERCEL_GIT_COMMIT_REF" != "main" ]`
2. **Crear base de datos Neon independiente:**
   - Crear un nuevo proyecto en Neon llamado `trama-full-orbit-db` y copiar su `DATABASE_URL` exclusivamente en el nuevo proyecto Vercel `trama-full-orbit`.
3. **Crear nuevo proyecto Vercel `trama-full-orbit`:**
   - Importar `viniciorm/trama-stellar`, asignar nombre `trama-full-orbit`, configurar **Production Branch** = `feature/full-orbit`, y definir:
     - `DATABASE_URL` = *(nueva cadena PostgreSQL de `trama-full-orbit-db`)*
     - `NEXT_PUBLIC_APP_URL` = `https://trama-full-orbit.vercel.app`
     - `NEXT_PUBLIC_WEBAUTHN_RP_ID` = `trama-full-orbit.vercel.app`
     - `NEXT_PUBLIC_WEBAUTHN_RP_NAME` = `TRAMA`
     - `TRAMA_PIN_ENCRYPTION_SECRET` = *(cadena aleatoria de >= 32 caracteres generada con `openssl rand -hex 32`)*
     - `TRAMA_TESTNET_ADMIN_SECRET` y `TRAMA_TESTNET_RESOLVER_SECRET` = *(cuentas Testnet nuevas y aisladas para Full Orbit)*
     - `TRUSTLESS_WORK_API_KEY` = *(clave de servidor para Trustless Work Core API v2 Testnet)*
     - `OZ_RELAYER_BASE_URL` = `https://channels.openzeppelin.com/testnet`
     - `OZ_RELAYER_API_KEY` = *(generada gratuitamente en `https://channels.openzeppelin.com/testnet/gen` con petición `GET`)*
     - `KOYWE_CRYPTO_API_BASE_URL` = `https://api.koywe.com/rest`
     - `KOYWE_CLIENT_ID` y `KOYWE_CLIENT_SECRET` = *(opcionales cuando Koywe habilite credenciales de partner Sandbox)*
