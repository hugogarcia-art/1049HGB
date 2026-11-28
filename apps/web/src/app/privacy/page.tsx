import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de privacidad | ReenWhats',
  description: 'Política de privacidad de ReenWhats, plataforma de captación, CRM y remarketing por WhatsApp.',
};

export default function PrivacyPage() {
  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '48px 20px 80px', color: 'var(--text, #1c2430)', lineHeight: 1.7 }}>
      <h1 style={{ fontSize: 30, marginBottom: 8 }}>Política de privacidad</h1>
      <p style={{ color: 'var(--muted, #667085)', marginTop: 0 }}>Última actualización: 23 de noviembre de 2026</p>

      <p>
        ReenWhats (&laquo;la plataforma&raquo;) es un servicio de captación, CRM y remarketing que se integra con
        la API oficial de WhatsApp Business Platform de Meta. Esta política explica qué datos tratamos, con qué
        finalidad y qué derechos tienes sobre ellos.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>1. Responsable del tratamiento</h2>
      <p>
        El responsable del tratamiento es el titular de la cuenta de ReenWhats contratada. Para cualquier consulta
        sobre tus datos puedes escribir a <strong>privacidad@reenwhats.com</strong>.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>2. Datos que tratamos</h2>
      <ul>
        <li>Datos de cuenta: nombre, correo electrónico y rol dentro del espacio de trabajo.</li>
        <li>Datos de contacto: nombre, número de teléfono y etiquetas que el usuario carga o que llegan por WhatsApp.</li>
        <li>Mensajes: contenido, fecha, estado de entrega y identificadores de Meta cuando usas la integración.</li>
        <li>Datos técnicos de Meta: identificador de la cuenta de mensajería (WABA) y del número de teléfono conectado.</li>
        <li>Archivos multimedia que subes para campañas, dentro del límite de 64 GB de la plataforma.</li>
      </ul>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>3. Finalidad y base legal</h2>
      <p>
        Usamos estos datos para gestionar tus contactos, enviar campañas que tú configures, mostrar métricas y
        cumplir obligaciones legales. Solo enviamos mensajes a personas que han otorgado su consentimiento o que
        han escrito antes a tu número, y respetamos la ventana de 24 horas de Meta y las bajas solicitadas.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>4. Proveedores y compartición</h2>
      <p>
        Los mensajes se envían a través de Meta Platforms, Inc. ReenWhats no vende datos personales y solo comparte
        información con proveedores necesarios para prestar el servicio, como el proveedor de alojamiento y Meta.
        Las credenciales de Meta se cifran en el servidor y nunca se exponen en el navegador.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>5. Conservación y seguridad</h2>
      <p>
        Conservamos los datos mientras la cuenta esté activa y durante el plazo que exija la legislación aplicable.
        Aplicamos control de acceso por espacio de trabajo, cifrado de credenciales y registro de auditoría.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>6. Tus derechos</h2>
      <p>
        Puedes solicitar el acceso, rectificación, exportación o eliminación de tus datos escribiendo a la dirección
        indicada en la sección 1. También puedes darte de baja respondiendo &laquo;stop&raquo; a un mensaje recibido.
      </p>

      <h2 style={{ fontSize: 20, marginTop: 32 }}>7. Cambios</h2>
      <p>
        Cualquier cambio en esta política se publicará en esta misma página con la fecha de actualización.
      </p>
    </main>
  );
}
