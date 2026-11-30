# FASES 3-4 — Interfaz visual premium (entregada)

## Objetivo
Convertir el frontend vacío/incompleto en una aplicación React funcional, conectada
exclusivamente a endpoints reales de la API, sobre el sistema visual `globals.css`
ya existente (glassmorphism, Montserrat, tema claro/oscuro, responsive).

## URL local
- **Web:** http://localhost:3000
- **API:** http://localhost:4000/api
- **Acceso local:** registra un espacio en `/registro` o configura
  `SEED_SUPERADMIN_EMAIL` y `SEED_SUPERADMIN_PASSWORD` en `.env` para crear el
  superadministrador. No hay credenciales de demostración predeterminadas.

Los datos del espacio de demostración se crearon en la base local de desarrollo a
través de los endpoints reales (18 contactos, 5 ventas verificadas, 3 segmentos y
2 campañas). No hay datos ficticios en el código fuente ni en producción.

## Archivos creados
```
apps/web/src/app/layout.tsx                    # Root layout, Montserrat, Providers
apps/web/src/app/page.tsx                      # Redirect a /dashboard
apps/web/src/app/[section]/page.tsx            # 13 secciones, parámetros q y segment
apps/web/src/app/login/page.tsx                # Login real (cookie httpOnly)
apps/web/src/app/registro/page.tsx             # Registro de empresa
apps/web/src/app/register/page.tsx             # Ruta histórica -> /registro
apps/web/src/lib/api.ts                        # Cliente HTTP con credenciales
apps/web/src/lib/format.ts                     # Formato, clasificaciones y límites
apps/web/src/lib/sections.ts                   # Catálogo único de módulos
apps/web/src/components/Providers.tsx          # QueryClient, tema y toasts
apps/web/src/components/ui.tsx                 # Card, StatCard, Modal, Pill, etc.
apps/web/src/components/charts.tsx             # LineChart, BarChart, DonutChart (SVG)
apps/web/src/components/AppShell.tsx           # Sidebar, topbar y enrutado de módulos
apps/web/src/components/modules/shared.tsx     # Ficha de contacto reutilizable
apps/web/src/components/modules/Dashboard.tsx
apps/web/src/components/modules/Contacts.tsx
apps/web/src/components/modules/Crm.tsx
apps/web/src/components/modules/Campaigns.tsx
apps/web/src/components/modules/Remarketing.tsx
apps/web/src/components/modules/Automations.tsx
apps/web/src/components/modules/Segments.tsx
apps/web/src/components/modules/Analytics.tsx
apps/web/src/components/modules/Operations.tsx # Archivos, WhatsApp, equipo, settings, facturación
docs/FASE-3-4-UI.md                            # Este documento
```

## Archivos modificados
```
apps/web/src/app/globals.css                   # Capa de aplicación sobre el sistema visual existente
apps/web/tsconfig.json                         # Excluye legacy-ui del typecheck
```

## Archivos preservados (no eliminados)
```
apps/web/legacy-ui/                            # UI paralela incompleta que no compilaba
```
Se movió a `legacy-ui/` (fuera del router de Next.js) porque importaba exportaciones
inexistentes (`clientApi`, `GlassCard`, `PageHeader`, etc.) y sus rutas `(app)`
colisionaban con `/[section]`. El código se conserva íntegro para su revisión.

## Módulos implementados (13)
Dashboard, Contactos, CRM, Campañas, Remarketing, Automatizaciones, Segmentos,
Analítica, Archivos multimedia, WhatsApp, Usuarios y equipo, Configuración y
Suscripción/facturación.

Todas las acciones escriben en la API real: alta/edición/archivo/eliminación de
contactos, importación/exportación CSV, acciones masivas (etiquetar, clasificar,
bajas y archivar), notas, reclasificación determinista, creación de segmentos y
campañas, preparación de destinatarios, duplicado, estadísticas, creación y
activación de automatizaciones, ejecución de reglas, subida/descarga/borrado de
archivos, conexión de WhatsApp vía Embedded Signup, verificación de plantillas,
envío de prueba, gestión de usuarios y cambio de plan.

## Verificaciones ejecutadas
| Prueba | Resultado |
|---|---|
| `npm run typecheck` | OK (API + Web) |
| `npm run build` | OK (6 rutas generadas, TypeScript limpio) |
| `npm test` (Vitest) | 3 archivos, 15 pruebas, 15 OK |
| Smoke HTTP `/`, `/login`, `/registro`, `/dashboard`, `/contactos`, `/campanas`, `/whatsapp` | 200 / 307 según corresponde |
| Smoke API con sesión | login OK, dashboard 18 contactos / 5 ventas, contactos total 18 |

## Decisiones de integridad
- No se afirma que WhatsApp está conectado: la UI muestra el estado real y exige credenciales Meta.
- No se simulan envíos: la UI avisa explícitamente que falta el worker de campañas.
- No se exponen secretos: los tokens se cifran en el servidor y no aparecen en el navegador.
- Se distinguen 64 GB de almacenamiento vs. límites reales de WhatsApp por tipo de archivo.
- Toda pantalla sin datos muestra estado vacío; nunca datos de ejemplo en el código.

## Queda pendiente (siguiente módulo)
1. **Worker de envíos** (`apps/worker`) con BullMQ/Redis: despacho idempotente,
   reintentos con backoff, ventanas de conversación de 24 h, plantillas aprobadas,
   rate limits por número y programación de campañas. Es el bloqueo funcional más importante.
2. Pruebas de integración de la nueva UI (Vitest + Testing Library) y E2E (Playwright).
3. Importación/exportación Excel (hoy solo CSV).
4. Capa LLM opcional sobre la clasificación determinista (nunca en lugar de `purchaseVerified`).
5. Correcciones menores de backend detectadas en la auditoría: `parseWebhook()` procesa
   solo el primer `change`; FK ausentes en `messages.campaignId` y `contacts.ownerId`;
   duplicidad `plans.limits` / `plan_limits`; `AuthController.me()` sin `AuthGuard`;
   coherencia `WEB_URL` vs `WEB_PORT` en CORS; rate limiting HTTP, S3 y backups.
