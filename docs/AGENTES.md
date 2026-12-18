# Agentes de contenido de la web de BET TV

Este documento explica cómo se actualiza el contenido de la página (noticias, pronósticos y marcadores), quién lo hace, con qué credenciales, y una propuesta para pasarlo a un flujo controlado por TI.

## 1. Qué son y dónde corren

- Es **una sola tarea programada de Claude** (Anthropic), llamada **"Noticias Bet TV"**, creada en la cuenta de Claude de Carolina Silva.
- Cada ejecución abre una sesión nueva y aislada en la nube de Anthropic. No corre en ningún servidor de Bet TV ni en la computadora de nadie, y no guarda estado entre ejecuciones.
- La tarea sigue unas instrucciones escritas en español (un "prompt"): qué buscar, cómo redactar y qué archivos puede tocar.
- Las otras tareas programadas de esa cuenta (reportes de plataformas, contactos, pronósticos personales) **no tocan la web**.

## 2. Horario (hora de Caracas)

| Corrida | Hora | Qué actualiza |
|---|---|---|
| Mañana | 6:44 a. m. | `news.json`, fotos de noticias, `picks.json`, `deportes.json` |
| Tarde | 3:44 p. m. | `news.json` y fotos de noticias |
| Noche | 10:44 p. m. | Solo `deportes.json` (marcadores finales del día) |

## 3. Qué hace en cada corrida

1. Lee el contenido publicado.
2. **Noticias:** busca en la web lo nuevo de las últimas 24 h, una búsqueda por competencia: LaLiga, Premier, Serie A, Bundesliga, Ligue 1, MLS, Saudi Pro League, Liga FUTVE, LVBP, LIDOM, MLB, NFL, NBA, ATP, Premier Padel, F1, boxeo y Red Bull. Prefiere fuentes serias (ESPN, AP, Marca, AS, Meridiano, Líder, NBA.com, Formula1.com…), redacta con sus propias palabras y deja en cada nota la fuente y el enlace. Si no hay nada nuevo, no inventa.
3. **Fotos:** para cada nota nueva busca una foto ilustrativa en Pixabay (sin marcas ni caras reconocibles), la reduce a 1000 px y la guarda en `fotos/noticias/<id>.jpg` con el crédito del autor.
4. **Pronósticos** (solo en la mañana): partidos del día y porcentajes calculados a partir de las cuotas publicadas por sitios de apuestas, sin el margen de la casa. Si no hay cuota, deja el porcentaje vacío; nunca lo inventa.
5. **Marcadores** (mañana y noche): resultados finales confirmados, partidos del día, líneas de altas/bajas si hay fuente y datos curiosos con fuente.
6. Publica los archivos en dos lugares: la maqueta en Claude y el repositorio de GitHub.

## 4. Qué archivos toca (y cuáles no)

- **Sí:** `news.json`, `picks.json`, `deportes.json` y `fotos/noticias/*.jpg`.
- **Nunca:** `index.html`, `src/`, `wrangler.jsonc`, `_headers`, `photos.json`, logos ni fotos fijas.

Importante: esta restricción hoy **está en las instrucciones, no en los permisos**. El acceso de GitHub que usa la tarea permite escribir en todo el repositorio. Por eso la propuesta de la sección 7.

El formato exacto de cada archivo está en `schemas/*.schema.json`.

## 5. Credenciales que usa

| Credencial | Para qué | Dónde está | Riesgo / acción recomendada |
|---|---|---|---|
| Acceso a GitHub (integración GitHub de Claude, autorizada en la cuenta personal) | Subir los JSON y fotos al repositorio | En la integración de Claude; no hay token escrito en archivos | Pasar a una cuenta o *app* de Bet TV con permiso **solo sobre una rama de contenido**, no sobre `main` |
| Clave de la API de Pixabay (cuenta personal, plan gratis) | Buscar fotos ilustrativas | Escrita dentro de las instrucciones de la tarea | Reemplazarla por una clave de Bet TV y **rotar la actual** |
| Clave de API-Sports | Marcadores en vivo | **No la usan los agentes.** Solo la usa el Worker (`/api/en-vivo`), como secreto `APISPORTS_KEY` en Cloudflare | Pasarla a una cuenta corporativa con plan pagado |

La tarea no usa contraseñas, cookies, datos de usuarios ni datos de pago.

## 6. Estado actual

- La publicación en GitHub **falla desde el 11/12/2026**: en el repositorio los JSON se quedaron en esa fecha, aunque la maqueta en Claude sí se actualiza. Con el flujo propuesto abajo, ese paso se rehace de todos modos.

## 7. Propuesta de flujo controlado (para acordar con TI)

1. El repositorio corporativo de TI protege `main` (*branch protection*): sin *push* directo, con revisión obligatoria y con la revisión automática "Validar datos" en verde.
2. El agente **solo** sube a una rama `contenido` y abre un *pull request* con los JSON y las fotos.
3. En cada *pull request* corre la revisión automática (`.github/workflows/validar-datos.yml` → `scripts/validar-datos.mjs`), que rechaza los cambios si:
   - un JSON no cumple su esquema (campos, tipos, rangos, enlaces solo `https://`);
   - algún texto trae HTML o código;
   - hay campos no previstos.
4. Un archivo `CODEOWNERS` hace que cualquier cambio fuera de `*.json` y `fotos/noticias/` necesite aprobación de TI.
5. Contenido aprueba (o TI automatiza la aprobación solo cuando el PR toca JSON y fotos y la validación pasa), y el despliegue lo hace el pipeline de TI.

Alternativa: el agente entrega los JSON en un almacenamiento (por ejemplo, un *bucket*) y el sistema de TI los valida y los publica por su cuenta.

Además, la página valida y limpia los datos otra vez al mostrarlos (ver `docs/SEGURIDAD.md`), así que un JSON malformado no puede inyectar código aunque llegara a publicarse.
