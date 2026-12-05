# Cómo vamos — reglas del proyecto

- **Novedades:** cada función nueva o cambio que Cele vaya a notar suma una entrada ARRIBA de `src/lib/novedades.js` (id único que no se cambia, fecha, título, detalle en lenguaje de Cele y, si aplica, `ir` a la pestaña). Al entrar, la app le muestra el cartel con lo que no vio. Sin entrada, el cambio no está terminado.
- `npm test` tiene que pasar (incluye `scripts/probar-novedades.mjs`).
- El backend (`apps-script/`) se publica aparte en el editor de Apps Script (nueva versión de la misma implementación). Publicar el backend antes que el front cuando cambian acciones.
- Repo público: nada de datos reales, secretos, URLs de webhooks ni contraseñas en el código; los secretos van en Propiedades del script.
