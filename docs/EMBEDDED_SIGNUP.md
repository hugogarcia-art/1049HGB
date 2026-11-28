# Flujo de Embedded Signup (WhatsApp Cloud API)

## Variables de entorno requeridas (servidor)
- `META_APP_ID`
- `META_APP_SECRET`
- `META_SYSTEM_USER_TOKEN`
- `META_WEBHOOK_VERIFY_TOKEN`
- `META_EMBEDDED_SIGNUP_CONFIG_ID` (configuración de Embedded Signup en Meta)
- `META_GRAPH_VERSION` (default `v27.0`)

## Flujo
1. El usuario hace clic en **"Embedded Signup"** en el módulo WhatsApp.
2. El frontend carga el SDK de Facebook y ejecuta `FB.login` con `response_type: 'code'`.
3. Meta devuelve un código de autorización.
4. El frontend inyecta el código en el formulario y llama a `POST /whatsapp/connect` con `code`, `wabaId`, `phoneNumberId`, `displayName`.
5. El backend intercambia el código por un access token (Graph API `oauth/access_token`).
6. El token se cifra (AES-256-GCM) y se guarda en `whatsapp_accounts`.
7. El número se registra en `whatsapp_phone_numbers`.

## Pendiente para producción
- Configurar la app en Meta Business Manager y obtener aprobación.
- Suscribir el webhook desde la app de Meta (el servidor no puede simularlo).
- Probar con una WABA real.