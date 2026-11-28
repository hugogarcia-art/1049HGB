# Arquitectura de SMART REMARKETING SAAS

## 1. Visión general
Plataforma SaaS multiempresa para captación, CRM y remarketing por WhatsApp Cloud API oficial.

## 2. Capas
- **Frontend**: Next.js 16 (App Router) + React 19 + TypeScript + Tailwind 4 + TanStack Query.
- **Backend**: NestJS + TypeScript, API REST, guards por rol/tenant.
- **Base de datos**: PostgreSQL + Drizzle ORM, migraciones versionadas.
- **Colas/Workers**: Redis + BullMQ (pendiente) para envío masivo.
- **Archivos**: Object Storage S3-compatible (pendiente) con multer en memoria.
- **Integración**: WhatsApp Cloud API vía paquete `whatsapp-provider`.

## 3. Multi-tenant
- Todas las tablas operativas tienen `tenant_id`.
- Aislamiento por backend (`requireTenant`) + índices; RLS recomendado en PostgreSQL.
- Roles: superadmin, admin, supervisor, agent.

## 4. Frontend
- Rutas: `/login`, `/registro`, `/(app)/[section]` (13 secciones).
- Componentes: `src/components/ui` (reutilizables), `src/components/modules` (por sección), `src/components/charts`.
- Estado servidor: TanStack Query con staleTime 15s.
- Tema: claro/oscuro persistido en localStorage.
- Datos demo: `src/lib/demo.ts` con flag `DEMO_MODE` para visualización.

## 5. Backend
- Módulos: auth, core (workspace + CRM), webhooks.
- Guards: `AuthGuard`, `RolesGuard`.
- Validación con Zod (shared schemas).
- Multer global para multipart (campo `file`).

## 6. Base de datos
- Esquema completo en `packages/database/src/schema.ts` (40+ tablas).
- Migraciones Drizzle en `packages/database/migrations`.
- Seed inicial en `apps/api/src/seed.ts`.

## 7. WhatsApp
- Capa de abstracción `whatsapp-provider` para soportar múltiples proveedores oficiales.
- Endpoints: status, connect, templates, test-send, refresh phone.
- Webhooks de Meta (pendiente completo).

## 8. Seguridad
- Cookies httpOnly, CORS con credenciales.
- No tokens en frontend.
- Validación de datos en backend.
- Rate limiting pendiente.

## 9. Despliegue
- Docker Compose para desarrollo.
- Variables: `API_URL`, `WEB_URL`, `API_PORT`, DB, etc.
- Monitoreo/logging pendiente.

## 10. Roadmap técnico
Ver sección 13 del prompt maestro. Entregables 3-12 pendientes.