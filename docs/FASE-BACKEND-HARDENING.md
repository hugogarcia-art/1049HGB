# Backend hardening — entregable paralelo (sin tocar frontend)

Trabajo ejecutado mientras Bean Free edita `apps/web/**`. **No se modificó ningún archivo del frontend.**

## Problema que impedía entrar al dashboard

`GET /api/auth/me` devolvía **401** con una sesión válida. `AppShell.tsx:47` redirige a `/login` cuando esa query falla, de modo que el usuario nunca podía permanecer en `/dashboard`.

### Causa raíz (dos defectos)

1. `AuthController.me()` no tenía `@UseGuards(AuthGuard)`. `@CurrentUser()` exige `req.user`, que ningún guard poblaba → 401.
2. Además, `AuthGuard` hacía `jwt.verify(...) as AuthUser`, pero el JWT guarda el id en `sub`, no en `id`. Aun con guard, `user.id` quedaba `undefined`: `/auth/me` devolvía `tenant: null` y `fullName` genérico, y cualquier auditoría por usuario era incorrecta.

### Corrección

- `@UseGuards(AuthGuard)` en `GET /auth/me`.
- `toAuthUser()` normaliza el payload JWT (`sub` → `id`) y valida que exista identificador.

## Otros arreglos de la auditoría

| Ítem | Archivo | Cambio |
|---|---|---|
| Webhooks multi-cambio | `packages/whatsapp-provider/src/meta-cloud.ts` | `parseWebhook()` ya no hace `return` en el primer `change`; agrega `changes[]` con `phoneNumberId`/`wabaId` por cambio y mantiene los arrays agregados por compatibilidad |
| Tipos | `packages/whatsapp-provider/src/types.ts` | Nuevo `WebhookChange`; `ParsedWebhook.changes` |
| Procesamiento | `apps/api/src/webhooks/webhook.service.ts` | Itera cada `change`, resuelve su propio tenant y aplica RLS por separado (soporta payloads multi-WABA) |
| CORS | `apps/api/src/main.ts` | Usa `WEB_URL`; si falta, lo deriva de `WEB_PORT` (antes quedaba fijo en `localhost:3000`) |
| Configuración | `.env.example` | Documenta `WEB_URL`, `AUTH_RATE_LIMIT` y `AUTH_RATE_WINDOW_MS` |
| Fuerza bruta | `apps/api/src/auth/rate-limit.ts` (nuevo) | `consumeRateLimit()` puro + `AuthRateLimitGuard` aplicado a login/registro (10 intentos/min por IP por defecto) |

## Archivos modificados

```
apps/api/src/auth/auth.controller.ts
apps/api/src/auth/guards.ts
apps/api/src/auth/rate-limit.ts            (nuevo)
apps/api/src/auth/rate-limit.test.ts       (nuevo)
apps/api/src/auth/guards.test.ts           (nuevo)
apps/api/src/webhooks/webhook.service.ts
apps/api/src/main.ts
packages/whatsapp-provider/src/meta-cloud.ts
packages/whatsapp-provider/src/types.ts
packages/whatsapp-provider/src/meta-cloud.test.ts
.env.example
docs/FASE-BACKEND-HARDENING.md             (nuevo)
```

## Verificación

| Prueba | Resultado |
|---|---|
| `npm run build:core` + `npm run build -w @sr/api` | OK |
| `npx tsc -p apps/api/tsconfig.json --noEmit` | OK |
| `npm test` | **7 archivos / 28 pruebas OK** |
| Login + `/auth/me` directo en :4000 | OK — `Jhovana Demo / Demo ReenWhats` |
| Login + `/auth/me` + dashboard **a través del proxy de Next en :3000** | OK |
| Dashboard real | 18 contactos, 4 calientes, 5 compradores, 5 ventas, Bs 3.846 |
| CORS con `Origin: http://localhost:3000` | `Access-Control-Allow-Origin` correcto + `credentials: true` |

**Estado de los servicios:** API activa con el build final en `http://localhost:4000/api` (worker incluido); web activa en `http://localhost:3000`.

## Observación para Bean Free (frontend)

Los errores de typecheck que había en `Analytics.tsx` y `Campaigns.tsx` ya fueron corregidos por Bean Free. `npx tsc -p apps/web/tsconfig.json --noEmit` pasa limpio; no se tocaron archivos de `apps/web/**` desde backend.

## Worker automático de campañas (nuevo)

Implementado sobre la tabla `jobs` ya existente, sin Redis ni nuevo paquete.

| Archivo | Responsabilidad |
|---|---|
| `apps/api/src/jobs/job-utils.ts` | Códigos reintentables de Meta (`130429`, `131057`, HTTP 429), marca `RETRYABLE:<code>:` y backoff exponencial 1→60 min |
| `apps/api/src/jobs/job-runner.service.ts` | Reclamo atómico con `UPDATE ... RETURNING`, manejo de `campaign.scheduled` y `campaign.dispatch`, reprogramación y cierre de trabajos |
| `apps/api/src/core/crm.service.ts` | `enqueueInTx()` evita trabajos duplicados; `createCampaign()` encola si hay `scheduledAt`; `updateCampaign()` reajusta `runAt`; `prepareRecipients()` encola el despacho |
| `apps/api/src/core/workspace.service.ts` | `dispatchCampaign()` marca los errores reintentables con la marca; nuevo `listJobs()` para observabilidad |
| `apps/api/src/core/workspace.controller.ts` | `GET /api/jobs` (protegido por `AuthGuard`) |
| `apps/api/src/app.module.ts` | Registro de `JobRunnerService` como provider |

El worker **reutiliza** `dispatchCampaign()`, que ya envía por Graph API; no duplica la lógica de envío. Respeta la ventana de 24 h, consentimiento y bajas porque esa validación ya vive en el despachador. Los destinatarios aceptados están protegidos por `campaign_recipient_unique` y por el `wamid` guardado, así que un reintento no reenvía un mensaje ya aceptado.

Configuración (`.env`): `QUEUE_ENABLED=true`, `JOB_POLL_MS=5000`, `JOB_MAX_ATTEMPTS=5`.

### Prueba end-to-end ejecutada

1. Campaña demo con `scheduledAt` futuro → `GET /api/jobs` mostró `campaign.scheduled` en `pending`.
2. `PATCH` a `scheduledAt` en el pasado → `runAt` se ajustó.
3. Siguiente ciclo del worker → `campaign.scheduled` pasó a **done** y preparó **18 destinatarios**.
4. El `campaign.dispatch` encolado pasó a **failed** con `No hay una cuenta de WhatsApp conectada`. Esto es correcto: sin credenciales Meta reales **no se simula ningún envío**.
5. Dashboard intacto: 18 contactos, 5 ventas, Bs 3.846.

## Conexión real con Meta WhatsApp Cloud API

Con las credenciales entregadas se configuraron `META_APP_ID`, `META_APP_SECRET`, `META_WABA_ID`, `META_SYSTEM_USER_TOKEN` y un `META_WEBHOOK_VERIFY_TOKEN` aleatorio en `.env` (secretos no versionados).

El ID entregado como «cuenta de mensajes» resultó ser el **WABA ID** (`Test Messaging Account`); el `phoneNumberId` real se obtuvo consultando `/{WABA_ID}/phone_numbers`: `1493336350528366` (`Test Number`).

| Pieza | Resultado |
|---|---|
| `POST /api/whatsapp/connect/env` | Importa el token desde el servidor, lo cifra con `TOKEN_ENCRYPTION_KEY` y hace upsert de cuenta + teléfono. El token nunca viaja al frontend. |
| `GET /api/whatsapp/status` | `connected=true`, 1 cuenta, 1 teléfono activo, app/secret/verify configurados, `webhookSubscribed=false`. |
| `GET /api/whatsapp/templates` | **5 plantillas** reales devueltas por Graph API. |
| Bug corregido | `SecretBox.encrypt()` devuelve `ciphertext/iv/tag`, pero la BD espera `tokenCiphertext/tokenIv/tokenTag`. Afectaba también al flujo OAuth; ahora `toStoredToken()` normaliza ambos y tiene prueba de regresión. |

El token entregado es de tipo **USER** y expira el `2026-11-23T07:00:00Z`. Para producción debe reemplazarse por un **System User Token** de largo plazo con `whatsapp_business_management` y `whatsapp_business_messaging`.

El webhook se configuró finalmente por Graph API (no por simulación): `POST /{APP_ID}/subscriptions` con `object=whatsapp_business_account`, callback HTTPS y `verify_token`; después `POST /{WABA_ID}/subscribed_apps` y el `override_callback_uri` del WABA. Los campos suscritos son `messages`, `message_template_status_update`, `account_update`, `history`, `smb_app_state_sync` y `smb_message_echoes` (los cuatro últimos son necesarios para coexistencia con la app de WhatsApp Business). La verificación GET de Meta responde `200` con el `hub.challenge`. Para local se usa un túnel HTTPS de Cloudflare; al ser temporal, hay que volver a configurar el callback si se reinicia.

`whatsappStatus()` consulta `/{WABA_ID}/subscribed_apps` en Graph API para reflejar el estado real del webhook y actualizar el flag local; antes devolvía un valor guardado desactualizado. El procesador de webhooks ignora eventos sin mensajes/estados para no generar reintentos con payloads de sincronización.

**Embedded Signup / coexistencia.** El exchange del código en `connectWhatsapp()` acepta `redirectUri` y el frontend fija exactamente el mismo valor (`origin + /`) en `FB.login` y en el exchange; sin eso Meta responde subcode 36008. El frontend escucha el `postMessage` `WA_EMBEDDED_SIGNUP` y lee los IDs desde `payload.data` (no desde la raíz), además de enviar `extras.featureType = whatsapp_business_app_onboarding` para mantener el número operativo en la app de WhatsApp Business del celular. En coexistencia el evento suele omitir `phone_number_id`, y el usuario puede pegar IDs de ejemplo: por eso el backend descubre WABA y teléfono desde el token (`/me/businesses` o `debug_token.granular_scopes`) y sobrescribe cualquier valor inventado.

**Estado del bloqueo de Meta (2026-11-23).** El panel de Webhooks quedó correcto y verificado: seis campos suscritos en v27.0 (`messages`, `history`, `account_update`, `message_template_status_update`, `smb_app_state_sync`, `smb_message_echoes`) y el challenge GET responde 200. En Facebook Login for Business se guardó y validó el OAuth Redirect URI `https://festivals-adams-sectors-surrounded.trycloudflare.com/`, con el dominio del túnel en los dominios permitidos del SDK. La política de privacidad está publicada en `apps/web/src/app/privacy/page.tsx` y expuesta en `https://festivals-adams-sectors-surrounded.trycloudflare.com/privacy`. El exchange sigue bloqueado porque la app solo tiene acceso estándar a `public_profile`; Facebook Login for Business exige Advanced Access, y la plantilla v4 de Embedded Signup exige además que la app sea Solution Partner/Tech Provider. No hay alternativa de API para la coexistencia: `POST /{WABA}/phone_numbers` + `request_code` + `verify_code` + `register` funciona con el token actual pero el número deja de operar en la app de WhatsApp Business del celular. El usuario no tiene documentos legales de Sportshop todavía y decidió continuar con el Test Number mientras tramita el NIT (o la Matrícula de Comercio del SEPREC) para pasar Business Verification. Sigue pendiente configurar `META_EMBEDDED_SIGNUP_CONFIG_ID` en `.env` una vez creada la configuración v4.

## Ajustes finales de esta sesión

- **Almacenamiento ampliado a 64 GB.** `STORAGE_MAX_BYTES` en `@sr/shared` pasó de 200 MB a `64 * 1024³`; el límite de `multer`, el mensaje de error de `/api/media` y los textos de `Operations.tsx` usan ahora la misma etiqueta (`STORAGE_MAX_LABEL`). Los límites reales de WhatsApp (imagen 5 MB, video/audio 16 MB, documento 100 MB, sticker 500 KB) se mantienen sin cambios porque son de Meta.
- **Migración rota reparada.** Se generó `0001_nappy_overlord.sql` (crea `payment_intents`) pero `migrations.generated.ts` estaba desactualizado, así que `migrate()` aplicaba RLS sobre una tabla inexistente y el API no arrancaba. Se regeneró con `npm run db:embed` (nuevo script) y se recompiló `@sr/database`.
- Se detuvo un `nest start --watch` huérfano que retenía la BD de PGlite y se relanzó el API limpio.

**Smoke test final:** `/auth/me`, `/dashboard/summary`, `/whatsapp/status`, `/whatsapp/templates` y `/jobs responden; 18 contactos, 5 ventas, Bs 3.846, WhatsApp conectado con 5 plantillas, `webhookSubscribed=true` y 2 jobs registrados.

## Módulo de facturación SaaS, lifecycle y admin (backend)

Se implementó el núcleo backend para activar/desactivar clientes por pago y vencimiento, sin tocar `apps/web/**`.

### Qué se agregó

- **Motor de pagos provider-agnóstico** en `apps/api/src/billing/`:
  - `BillingProviders` con alias y validación de configuración.
  - Proveedores: `qr` (QR/transferencia con confirmación admin), `paypal` (Orders v2), `binance` (Binance Pay), `card` (Stripe Checkout).
  - Si faltan credenciales, la API responde `503` con las variables faltantes; **nunca simula cobro real**.
  - Webhooks firmados: PayPal verificado por API, Stripe por `Stripe-Signature` HMAC+timestamp, Binance por HMAC de cabeceras.
  - Idempotencia por `webhook_events.event_key`.
- **Ciclo de vida de suscripciones**:
  - `SubscriptionAutomationService` ahora delega en `BillingService.expireDueSubscriptions()`.
  - Vencidas/trial vencido pasan a `subscriptions.status=expired` y `tenants.status=suspended`.
  - Pago confirmado/reactivado extiende periodo (`BILLING_PERIOD_DAYS`) desde `currentPeriodEnd` si aún no vence, o desde ahora.
  - Genera borradores de recordatorio de renovación (audit log) antes del vencimiento.
- **IA integrada** (`BillingAiService`):
  - `assessChurnRisk()` determinista (estado, días restantes, pagos, uso).
  - `generateRenewalMessage()` usa OpenAI/AI si hay `AI_API_KEY`/`OPENAI_API_KEY`; fallback a plantilla segura.
  - `explainRisk()` opcional con IA, con fallback determinista.
- **Endpoints admin/superadmin**:
  - `GET /api/platform/overview` y `/api/platform/metrics` (métricas financieras/clientes).
  - `GET /api/platform/tenants` (lista billing por tenant).
  - `GET /api/platform/tenants/:id/billing`.
  - `POST /api/platform/tenants/:id/activate` `{days?}`.
  - `POST /api/platform/tenants/:id/suspend` `{reason?}`.
  - `POST /api/platform/tenants/bulk-activate` `{tenantIds,days?}`.
  - `GET /api/platform/payments` filtros `tenantId,status,provider,limit`.
  - `POST /api/platform/payments/:id/confirm` confirmación manual (QR/transferencia).
  - `GET /api/platform/tenants/:id/risk` y `POST /api/platform/tenants/:id/reminder`.
- **Endpoints tenant/billing**:
  - `GET /api/billing` ahora devuelve billing completo desde `BillingService`.
  - `GET /api/billing/providers` estado de proveedores.
  - `POST /api/billing/checkout` acepta `provider`.
  - `POST /api/billing/checkout/start` crea tenant/usuario si aplica y genera intent real por proveedor.
  - `POST /api/billing/checkout/verify` solo confirma QR por código; los otros proveedores se confirman por webhook.
  - `POST /api/billing/payments/:id/confirm` (tenant, con auditoría).
- **Webhook de pagos**: `POST /api/webhooks/billing/:provider` con `rawBody` y verificación de firma.

### Variables de entorno nuevas

Ver `.env.example`: `APP_PUBLIC_URL`, `BILLING_*`, `PAYMENT_QR_*`, `PAYPAL_*`, `BINANCE_PAY_*`, `STRIPE_*`, tasas FX explícitas.

### Pruebas

- `npm run build:core` OK.
- `npx tsc -p apps/api/tsconfig.json --noEmit` OK.
- `npm test` OK: **10 archivos / 39 pruebas**.
- Nuevas pruebas: `apps/api/src/billing/billing-ai.test.ts`, `apps/api/src/billing/billing.utils.test.ts`.

### Pendiente / faltante

- **Credenciales reales** de PayPal/Binance/Stripe y `PAYMENT_QR_PAYLOAD`; sin ellas los proveedores externos devuelven “no configurado”.
- **Webhook público estable** para pagos; Cloudflare quick tunnel es temporal.
- **UI admin** en `apps/web` (ReenWhatsAdmin) no se tocó por edición concurrente; falta pantalla financiera/clientes/riesgo usando los endpoints nuevos.
- **Envío real del recordatorio por WhatsApp**: hoy se genera borrador/auditoría; falta job que lo envíe respetando consentimiento, ventana 24h y opt-out.
- **Conciliación avanzada**: polling/reconcile por provider para pagos pendientes sin webhook.
- **Pruebas de integración** con BD/firmas reales de cada proveedor (actualmente unitarias/utilitarias).
- **Migración/embebido**: no se cambió schema; la migración 0002 existente ya cubre `verificationCode/verifiedAt`. Si se agregan campos de auditoría de billing, generar migración y ejecutar `npm run db:embed`.

## Pendiente del backend

1. FKs ausentes (`messages.campaignId`, `contacts.ownerId`) y duplicidad `plans.limits` / `planLimits`. No se tocaron para no romper la base demo mientras hay desarrollo concurrente.
2. Inicializar Git: el workspace no es repositorio, no hay rollback.
3. La campaña `Prueba worker (demo)` sigue etiquetada como demo. Ya hay cuenta real conectada, pero **no se envió ningún mensaje** sin destinatario con consentimiento confirmado.
