# Ajustes de seguridad (rama `produccion-seguridad`)

Cambios hechos tras la revisión de Ciberseguridad del 18/12/2026.

## Página (`index.html`)

- **Validación de datos (XSS):** todo lo que llega de `news.json`, `picks.json`, `deportes.json`, `photos.json` y `/api/en-vivo` pasa por funciones de limpieza (`cleanNews`, `cleanPick`, `cleanDep`, `cleanPhotos`, `cleanLive`) antes de mostrarse:
  - textos con largo máximo, y luego escapados con `esc()`;
  - números convertidos y limitados a su rango (porcentajes 0–100, marcadores 0–999, IDs enteros);
  - enlaces e imágenes solo `https://` o rutas locales sin `..` (`safeUrl`); cualquier otro esquema (`javascript:`, `data:`…) se descarta;
  - estados de partido solo `on`, `fin` o `sched`.
- **Sin simulador:** se eliminó el simulador de marcadores aleatorios (`tickLive`). La sección "En vivo" solo muestra datos reales de `/api/en-vivo`; si el servicio no responde, lo dice.
- **Metadato de prototipo eliminado:** se quitó `<meta name="claude:search">`.
- **Señal HLS propia:** `BETTV_CONFIG.hls` (al inicio del script, o `window.BETTV_CONFIG` antes de cargar la página) recibe la URL `https://…m3u8`. Safari la reproduce directo; para Chrome y Firefox hay que servir `hls.js` desde el mismo dominio (`window.Hls`). Mientras esté vacía, se usa el reproductor de Kick.

## Servidor (`src/index.js`, Cloudflare Worker)

- **CORS restringido:** `/api/en-vivo` solo responde CORS a los orígenes de `ALLOWED_ORIGINS` (por defecto `https://bettvstreaming.com` y `https://www.bettvstreaming.com`). Antes estaba abierto con `*`. La página no necesita CORS porque consulta su propio dominio.
- Solo acepta `GET`, `HEAD` y `OPTIONS`.
- Cabeceras de seguridad en la API: `nosniff`, `HSTS`, `Referrer-Policy`, `CSP default-src 'none'`, `X-Frame-Options: DENY`.
- La clave de API-Sports solo se lee del secreto `APISPORTS_KEY`. No está en el código ni en el repositorio.

## Cabeceras de la página (`_headers`)

`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy`.

- La CSP permite solo lo que la página usa: Google Fonts, escudos de `media.api-sports.io` y el reproductor de Kick. Al conectar la señal HLS, agregar su dominio en `media-src` y `connect-src`.
- Todavía usa `'unsafe-inline'` para scripts y estilos, porque la página es un solo archivo. Si TI lo requiere, el siguiente paso es separar el JS y el CSS en archivos y quitar `'unsafe-inline'`.

## Datos

- Esquemas JSON en `schemas/` y validador sin dependencias en `scripts/validar-datos.mjs` (`node scripts/validar-datos.mjs`).
- Revisión automática en GitHub: `.github/workflows/validar-datos.yml`, que corre en cada *pull request*.

## Pendiente de definir con TI / negocio

- Repositorio y Cloudflare (o servidor) corporativos; *branch protection* y `CODEOWNERS`.
- Plan pagado de API-Sports con cuenta corporativa, o conexión al `/api/gateway` propio.
- URL HLS de la señal.
- Anuncios (Lotería de La Guaira, Euphoria, Highland Cup, La Marina) y episodios/horarios de ejemplo de las páginas de programas: validar con negocio o retirar.
