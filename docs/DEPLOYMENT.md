# Checklist de despliegue — SMART REMARKETING SAAS

## 1. Infraestructura
- [ ] Servidor Linux (Ubuntu 22.04+).
- [ ] Docker y Docker Compose instalados.
- [ ] PostgreSQL 15+ (gestionado o contenedor).
- [ ] Redis 7+ (para colas en producción).
- [ ] Object Storage S3-compatible (o disco persistente para `STORAGE_LOCAL_DIR`).
- [ ] Dominio con HTTPS (Let's Encrypt).

## 2. Variables de entorno
Copiar `.env.example` (generar desde `.env`) y ajustar:
- `NODE_ENV=production`
- `DATABASE_DRIVER=production`
- `DATABASE_URL=postgresql://...`
- `REDIS_URL=redis://...`
- `JWT_SECRET` (32+ bytes hex)
- `TOKEN_ENCRYPTION_KEY` (64 hex)
- `META_APP_ID`, `META_APP_SECRET`, `META_SYSTEM_USER_TOKEN`
- `META_WEBHOOK_VERIFY_TOKEN`
- `META_EMBEDDED_SIGNUP_CONFIG_ID`
- `AI_API_KEY` (opcional, clave heredada del servidor si el workspace no configura OpenAI)
- `AI_IMAGE_MODEL=gpt-image-2.6-flare` (opcional; modelo rápido predeterminado)
- `WEB_URL=https://tu-dominio.com`
- `API_URL=https://api.tu-dominio.com`
- `API_PUBLIC_URL=https://api.tu-dominio.com` (URL pública de la API para generar el callback de Meta)

## 3. Build
```bash
npm run build:core
npm run build -w @sr/api
npm run build -w @sr/web
```

## 4. Migraciones
La API ejecuta migraciones automáticamente al iniciar (`migrate()`). Verificar logs de arranque.
Si el esquema ya contiene objetos de una migración no registrada, el runner tolera duplicados de objetos DDL; otros errores siguen cancelando el arranque.

## 5. Seed inicial
Definir `SEED_SUPERADMIN_EMAIL` y `SEED_SUPERADMIN_PASSWORD` antes del primer arranque.

## 6. Meta / WhatsApp
- [ ] App de Meta creada y en modo Live.
- [ ] Webhook configurado apuntando a `https://api.tu-dominio.com/api/webhooks/whatsapp`.
- [ ] Verify token coincidente.
- [ ] Embedded Signup config creado.

## 6.1 Facebook / Instagram / Meta Ads
- Configurar `META_OAUTH_REDIRECT_URI` en la API con la ruta de callback de la web. En Render: `https://reenwhats-web.onrender.com/meta/callback`.
- Registrar exactamente esa misma URI en Meta Login for Business > Valid OAuth Redirect URIs.
- Añadir los dominios `reenwhats-web.onrender.com` y `reenwhats-api.onrender.com` a App Domains.
- La conexión solicita `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `ads_read`, `ads_management` y `business_management`. Solicitar revisión/acceso avanzado para publicar con usuarios que no sean roles de la app.
- ReenAds crea campañas y anuncios en estado pausado para revisión; no activa gasto automáticamente.
- ReenManager publica en el feed de páginas de Facebook. La publicación directa en Instagram, Stories y Reels requiere implementación/permisos adicionales.

## 6.2 Webhook de WhatsApp y OpenAI por workspace
- En Configuración, cada usuario puede generar su token de verificación del webhook. Se muestra una sola vez; al rotarlo, el token anterior de ese usuario deja de funcionar.
- Copiar la URL de callback y el token en la configuración de WhatsApp de Meta. Guardar el App Secret de Meta en el workspace para validar las firmas de los eventos.
- Un administrador puede guardar una API key de OpenAI y cargar los modelos GPT disponibles para esa cuenta. El modelo seleccionado se comparte con las funciones de IA del workspace; la lista se obtiene directamente de OpenAI.
- Las claves guardadas se cifran con `TOKEN_ENCRYPTION_KEY`. Mantener esa variable estable: cambiarla sin migrar las claves existentes impide descifrarlas. Las variables heredadas del servidor siguen como fallback para workspaces sin configuración propia.

## 7. Monitoreo
- [ ] Logs centralizados (pino/winston).
- [ ] Health check endpoint (`/api/health`).
- [ ] Alertas de error (Sentry o similar).
- [ ] Backups de PostgreSQL diarios.

## 8. Seguridad
- [ ] CORS restringido a `WEB_URL`.
- [ ] Rate limiting activo.
- [ ] Cookies `secure`, `sameSite`.
- [ ] Secretos fuera del repositorio.