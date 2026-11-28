# Entregable — Landing page pública

**Fecha:** 23 de noviembre de 2026  
**Alcance:** `apps/web/src/app/page.tsx` y estilos en `apps/web/src/app/globals.css`.

## Objetivo

Que la ruta raíz `/` deje de redirigir directamente al dashboard y muestre un sitio público con:

- Accesos reales a **Iniciar sesión** (`/login`) y **Crear cuenta / Registrarse** (`/registro`).
- Beneficios de la aplicación, redactados a partir de funcionalidades implementadas.
- Una sección final de conversión con los mismos accesos.

## Cambios realizados

1. `apps/web/src/app/page.tsx`
   - Antes: `redirect('/dashboard')`.
   - Ahora: landing con navegación, hero, 6 beneficios, CTA final y footer.
   - Beneficios mostrados: captura automática, clasificación con IA, CRM inteligente, remarketing masivo, analítica real y multiempresa seguro.
   - Todos los enlaces usan `next/link` y apuntan a rutas existentes; no hay botones decorativos.

2. `apps/web/src/app/globals.css`
   - Estilos de la landing reutilizando las variables de diseño existentes (`--glass`, `--border`, `--text`, `--muted`, `.btn`, `.gradient-text`).
   - Animaciones de entrada con `IntersectionObserver` respetando `prefers-reduced-motion` (cuando aplica el sistema global).
   - Diseño responsive y modo claro/oscuro heredados de la plataforma.

3. Metadatos de la página
   - Título y descripción orientados a captación orgánica de la plataforma.

## Verificación

- `npm run typecheck` → correcto.
- `npm run build -w @sr/web` → correcto; `/` aparece como ruta estática prerenderizada.
- `npm test` → 8 archivos / 31 pruebas, todas correctas.

## Notas y pendientes

- Durante la implementación se detectó una edición concurrente del mismo archivo desde otro proceso que trabaja en `apps/web`; se conservó la versión coherente con los estilos globales y se eliminó un archivo CSS modular que quedó sin uso.
- La landing no muestra cifras de clientes ni resultados inventados.
- Se quitó del CTA final la afirmación «Sin datos ficticios» mientras `DEMO_MODE` siga activo en el dashboard interno, para no presentar como operativo un estado que aún no lo es.
- Pendientes opcionales de una siguiente iteración: sección de precios/planes, preguntas frecuentes, enlace a la política de privacidad y un selector de idioma. No se agregaron para no introducir textos no validados por el negocio.
