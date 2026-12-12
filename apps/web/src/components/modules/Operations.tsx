'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CircleCheck,
  CreditCard,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Globe2,
  Image as ImageIcon,
  KeyRound,
  MapPin,
  MessageCircle,
  RefreshCw,
  Send,
  QrCode as QrCodeIcon,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  UserCog,
  X,
} from 'lucide-react';
import { api, type AuthUser } from '@/lib/api';
import { bytes, formatDate, formatMoney, formatNumber, STORAGE_MAX_LABEL, WHATSAPP_LIMITS } from '@/lib/format';
import { AMERICAN_COUNTRIES, AMERICAN_CURRENCIES } from '@sr/shared';
import { useToast } from '../Providers';
import { Bar, Card, EmptyState, Field, LoadingState, Modal, Notice, PageHeading, Pill } from '../ui';

declare global {
  interface Window {
    FB?: any;
    fbAsyncInit?: () => void;
  }
}

/* ------------------------------- Archivos ------------------------------ */

type Media = Record<string, any> & {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: string | number;
  kind: string;
  createdAt: string;
  whatsappMaxBytes?: number;
  whatsappCompatible?: boolean;
  note?: string | null;
};

export function MediaModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState('document');
  const media = useQuery({ queryKey: ['media'], queryFn: () => api.get<Media[]>('/media') });

  const upload = useMutation({
    mutationFn: (file: File) => api.upload<Media & { note?: string | null }>('/media', file, { kind }),
    onSuccess: (result) => {
      notify(result.note ?? 'Archivo almacenado correctamente', result.note ? 'error' : 'success');
      queryClient.invalidateQueries({ queryKey: ['media'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/media/${id}`),
    onSuccess: () => { notify('Archivo eliminado', 'success'); queryClient.invalidateQueries({ queryKey: ['media'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const items = media.data ?? [];
  const used = items.reduce((sum, item) => sum + Number(item.sizeBytes), 0);

  return (
    <>
      <PageHeading
        eyebrow="Biblioteca"
        title="Archivos multimedia"
        description={`Almacenamiento de la plataforma hasta ${STORAGE_MAX_LABEL} por archivo. El lÃ­mite real de envÃ­o depende del tipo de archivo en WhatsApp.`}
        actions={
          <>
            <select className="select" value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Tipo de archivo">
              <option value="image">Imagen</option>
              <option value="video">Video</option>
              <option value="audio">Audio</option>
              <option value="document">Documento</option>
            </select>
            <button className="btn btn-primary" type="button" disabled={upload.isPending} onClick={() => fileRef.current?.click()}>
              <Upload size={14} /> {upload.isPending ? 'Subiendoâ€¦' : 'Subir archivo'}
            </button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) upload.mutate(file);
                event.target.value = '';
              }}
            />
          </>
        }
      />

      <Notice>
        La plataforma admite archivos de hasta <strong>{STORAGE_MAX_LABEL}</strong>, pero WhatsApp Cloud API limita el envÃ­o a{' '}
        <strong>imagen 5 MB, video/audio 16 MB, documento 100 MB y sticker 500 KB</strong>. Un archivo puede almacenarse y no ser apto para envÃ­o; la interfaz lo marca expresamente.
      </Notice>

      <Card title="LÃ­mites oficiales por tipo" subtitle="No se eluden ni se falsean los lÃ­mites de Meta">
        <div className="grid-3">
          {Object.entries(WHATSAPP_LIMITS).map(([type, limit]) => (
            <div key={type} className="glass-subtle" style={{ padding: 11 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'capitalize' }}>{type}</span>
                <Pill color="blue">{limit.label}</Pill>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Archivos almacenados" subtitle={media.isError ? 'No se pudo consultar la biblioteca' : `${items.length} archivos Â· ${bytes(used)} usados`}>
        {media.isLoading ? <LoadingState /> : media.isError ? (
          <EmptyState
            title="No se pudieron cargar los archivos"
            description="Comprueba tu conexiÃ³n e intÃ©ntalo de nuevo."
            action={<button className="btn btn-sm" type="button" onClick={() => media.refetch()}>Reintentar</button>}
          />
        ) : !items.length ? (
          <EmptyState title="Biblioteca vacÃ­a" description="Sube imÃ¡genes, videos o documentos para usarlos en campaÃ±as y mensajes." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Archivo</th><th>Tipo</th><th>TamaÃ±o</th><th>WhatsApp</th><th>Fecha</th><th>Acciones</th></tr></thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        {item.kind === 'image' ? <ImageIcon size={14} style={{ color: '#8b5cf6' }} /> : <FileText size={14} style={{ color: '#3b82f6' }} />}
                        <span style={{ fontSize: 11, fontWeight: 600 }}>{item.filename}</span>
                      </div>
                    </td>
                    <td><span className="badge-soft" style={{ fontSize: 9 }}>{item.kind}</span></td>
                    <td style={{ fontSize: 11 }}>{bytes(item.sizeBytes)}</td>
                    <td>
                      {item.whatsappCompatible === false ? (
                        <Pill color="red">Excede el lÃ­mite</Pill>
                      ) : (
                        <Pill color="green">Apto para envÃ­o</Pill>
                      )}
                      {item.note ? <div style={{ fontSize: 9, color: '#f59e0b', marginTop: 4, maxWidth: 220 }}>{item.note}</div> : null}
                    </td>
                    <td style={{ fontSize: 10, color: 'var(--muted)' }}>{formatDate(item.createdAt)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 5 }}>
                        <a className="btn btn-sm" href={api.csvUrl(`/media/${item.id}/download`)} target="_blank" rel="noreferrer" title="Descargar"><Download size={12} /></a>
                        <button className="btn btn-sm btn-danger" type="button" disabled={remove.isPending} onClick={() => {
                          if (window.confirm(`Â¿Eliminar ${item.filename}?`)) remove.mutate(item.id);
                        }} title="Eliminar"><Trash2 size={12} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/* ------------------------------ WhatsApp ------------------------------- */

type WaStatus = {
  connected: boolean;
  accounts: Array<Record<string, any> & { id: string; wabaId: string; name: string | null; status: string; qualityRating: string | null; messagingLimit: string | null; throughput: number | null }>;
  phones: Array<Record<string, any> & { phoneNumberId: string; displayName: string | null; e164: string | null; status: string; qualityRating: string | null; messagingLimit: string | null; webhookSubscribed: boolean | null }>;
  config: { appId: string | null; configId: string | null; appIdConfigured: boolean; appSecretConfigured: boolean; verifyTokenConfigured: boolean };
};

export function WhatsappModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [connectOpen, setConnectOpen] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [form, setForm] = useState({ code: '', wabaId: '', phoneNumberId: '', displayName: '', redirectUri: '' });
  const [testForm, setTestForm] = useState({ phoneNumberId: '', to: '', message: '' });

  // Embedded Signup v4 publica waba_id y phone_number_id en un postMessage;
  // el callback de FB.login solo entrega el cÃ³digo. Los capturamos para no
  // pedir IDs a mano y para que el formulario llegue listo al usuario.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!event.origin.endsWith('facebook.com')) return;
      let payload: any;
      try {
        payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (payload?.type !== 'WA_EMBEDDED_SIGNUP') return;
      // Formato real: { type, event, data: { waba_id, phone_number_id } }.
      // En coexistencia phone_number_id suele omitirse; el backend lo descubre.
      const details = payload.data ?? {};
      const wabaId = details.waba_id ?? details.wabaId;
      const phoneNumberId = details.phone_number_id ?? details.phoneNumberId;
      if (!wabaId && !phoneNumberId) return;
      setForm((current) => ({
        ...current,
        ...(wabaId ? { wabaId: String(wabaId) } : {}),
        ...(phoneNumberId ? { phoneNumberId: String(phoneNumberId) } : {}),
      }));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const status = useQuery({ queryKey: ['whatsapp-status'], queryFn: () => api.get<WaStatus>('/whatsapp/status') });
  const templates = useQuery({
    queryKey: ['whatsapp-templates'],
    queryFn: () => api.get<any[]>('/whatsapp/templates'),
    enabled: Boolean(status.data?.connected),
    retry: false,
  });

  const connect = useMutation({
    mutationFn: () => api.post('/whatsapp/connect', form),
    onSuccess: (result: any) => {
      setConnectOpen(false);
      notify(result.note ?? 'Cuenta conectada', 'success');
      queryClient.invalidateQueries({ queryKey: ['whatsapp-status'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  function buildEmbeddedSignupUrl() {
    const appId = data?.config.appId;
    if (!appId) return null;
    const redirectUri = `${window.location.origin}/whatsapp`;
    const scope = 'whatsapp_business_management,whatsapp_business_messaging';
    return `https://www.facebook.com/v27.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&response_type=code`;
  }

  function launchEmbeddedSignup() {
    const url = buildEmbeddedSignupUrl();
    if (!url) {
      notify('META_APP_ID no estÃ¡ configurado en el servidor', 'error');
      return;
    }
    window.location.href = url;
  }

  async function openQrSignup() {
    const url = buildEmbeddedSignupUrl();
    if (!url) {
      notify('META_APP_ID no estÃ¡ configurado en el servidor', 'error');
      return;
    }
    try {
      const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 280 });
      setQrDataUrl(dataUrl);
      setQrOpen(true);
    } catch (e: any) {
      notify(e?.message || 'No se pudo generar el QR', 'error');
    }
  }

  // Capturar cÃ³digo de OAuth al regresar de Facebook
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) {
      setForm((current) => ({
        ...current,
        code,
        redirectUri: `${window.location.origin}/whatsapp`,
      }));
      setConnectOpen(true);
      notify('CÃ³digo de autorizaciÃ³n recibido. Completa WABA y nÃºmero para finalizar.', 'success');
      window.history.replaceState({}, '', '/whatsapp');
    }
  }, [notify]);

  const refresh = useMutation({
    mutationFn: (phoneNumberId: string) => api.post(`/whatsapp/phones/${phoneNumberId}/refresh`),
    onSuccess: () => { notify('Estado del nÃºmero actualizado desde Meta', 'success'); queryClient.invalidateQueries({ queryKey: ['whatsapp-status'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const connectFromEnv = useMutation({
    mutationFn: () => api.post('/whatsapp/connect/env', {}),
    onSuccess: (result: any) => {
      notify(result.note ?? 'Cuenta configurada desde el servidor', 'success');
      queryClient.invalidateQueries({ queryKey: ['whatsapp-status'] });
      queryClient.invalidateQueries({ queryKey: ['whatsapp-templates'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const testSend = useMutation({
    mutationFn: () => api.post('/whatsapp/test-send', testForm),
    onSuccess: () => { setTestOpen(false); notify('Mensaje de prueba enviado a travÃ©s de la API oficial', 'success'); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  if (status.isLoading) return <LoadingState />;
  const data = status.data;

  return (
    <>
      <PageHeading
        eyebrow="Canal oficial"
        title="WhatsApp Business"
        description="ConexiÃ³n con WhatsApp Business Cloud API de Meta. Sin WhatsApp Web ni mÃ©todos no oficiales."
        actions={
          <>
            <button className="btn" type="button" onClick={() => status.refetch()}><RefreshCw size={14} /> Verificar estado</button>
            <button className="btn" type="button" onClick={() => connectFromEnv.mutate()} disabled={connectFromEnv.isPending}>
              <ShieldCheck size={14} /> {connectFromEnv.isPending ? 'Importandoâ€¦' : 'Usar configuraciÃ³n .env'}
            </button>
            <button className="btn" type="button" onClick={openQrSignup}>
              <QrCodeIcon size={14} /> QR conexiÃ³n oficial
            </button>
            <button className="btn" type="button" onClick={launchEmbeddedSignup} disabled={signupLoading}>
              <MessageCircle size={14} /> {signupLoading ? 'Abriendo Meta...' : 'Embedded Signup'}
            </button>
            <button className="btn btn-primary" type="button" onClick={() => setConnectOpen(true)}><MessageCircle size={14} /> Conectar cuenta</button>
          </>
        }
      />

      {!data ? (
        <Notice>No se pudo consultar el estado de WhatsApp. Revisa la conexiÃ³n con la API.</Notice>
      ) : (
        <>
          <Card title="Estado de la integraciÃ³n" subtitle="ConfiguraciÃ³n servidor y cuentas registradas">
            <div className="grid-3" style={{ marginBottom: 14 }}>
              {[
                { label: 'META_APP_ID', value: data.config.appIdConfigured },
                { label: 'META_APP_SECRET', value: data.config.appSecretConfigured },
                { label: 'WEBHOOK_VERIFY_TOKEN', value: data.config.verifyTokenConfigured },
              ].map((item) => (
                <div key={item.label} className="glass-subtle" style={{ padding: 11, display: 'flex', gap: 8, alignItems: 'center' }}>
                  {item.value ? <CircleCheck size={15} style={{ color: '#22c55e' }} /> : <X size={15} style={{ color: '#ef4444' }} />}
                  <span style={{ fontSize: 10, fontFamily: 'monospace' }}>{item.label}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 9, color: 'var(--muted)' }}>{item.value ? 'configurado' : 'faltante'}</span>
                </div>
              ))}
            </div>

            {!data.connected ? (
              <Notice>
                No hay una cuenta conectada. La captura de contactos y el envÃ­o no estarÃ¡n activos hasta completar el Embedded Signup de Meta con credenciales reales. No se simula ninguna conexiÃ³n.
              </Notice>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#86efac', fontSize: 12, fontWeight: 600 }}>
                <ShieldCheck size={16} /> Cuenta de WhatsApp conectada correctamente
              </div>
            )}
          </Card>

          <div className="grid-2">
            <Card title="Cuentas WABA" subtitle="Warning Account de WhatsApp Business">
              {!data.accounts.length ? <EmptyState title="Sin cuentas" description="Conecta tu cuenta desde el botÃ³n Conectar cuenta." /> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {data.accounts.map((account) => (
                    <div key={account.id} className="glass-subtle" style={{ padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 12 }}>{account.name ?? 'Sin nombre'}</strong>
                        <Pill color={account.status === 'connected' ? 'green' : 'orange'}>{account.status}</Pill>
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 6, fontFamily: 'monospace' }}>WABA {account.wabaId}</div>
                      <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 10, color: 'var(--muted)' }}>
                        <span>Calidad: <strong style={{ color: 'var(--text)' }}>{account.qualityRating ?? 'â€”'}</strong></span>
                        <span>LÃ­mite: <strong style={{ color: 'var(--text)' }}>{account.messagingLimit ?? 'â€”'}</strong></span>
                        <span>Throughput: <strong style={{ color: 'var(--text)' }}>{account.throughput ?? 'â€”'}</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card title="NÃºmeros de telÃ©fono" subtitle="Estado real consultado en Graph API">
              {!data.phones.length ? <EmptyState title="Sin nÃºmeros" description="Los nÃºmeros aparecen tras completar el registro con Meta." /> : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  {data.phones.map((phone) => (
                    <div key={phone.phoneNumberId} className="glass-subtle" style={{ padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700 }}>{phone.displayName ?? 'Sin nombre'}</div>
                          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 3 }}>{phone.e164 ?? 'Sin nÃºmero verificado'}</div>
                        </div>
                        <button className="btn btn-sm" type="button" disabled={refresh.isPending} onClick={() => refresh.mutate(phone.phoneNumberId)}><RefreshCw size={12} /> Actualizar</button>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 9 }}>
                        <Pill color="blue">ID {phone.phoneNumberId}</Pill>
                        <Pill color={phone.qualityRating === 'GREEN' ? 'green' : 'orange'}>{phone.qualityRating ?? 'Sin calificaciÃ³n'}</Pill>
                        <Pill color="violet">{phone.messagingLimit ?? 'Sin lÃ­mite'}</Pill>
                        <Pill color={phone.webhookSubscribed ? 'green' : 'red'}>{phone.webhookSubscribed ? 'Webhook activo' : 'Webhook pendiente'}</Pill>
                      </div>
                    </div>
                  ))}
                  <button className="btn btn-sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => {
                    setTestForm((current) => ({ ...current, phoneNumberId: data.phones[0]?.phoneNumberId ?? '' }));
                    setTestOpen(true);
                  }}><Send size={12} /> Enviar mensaje de prueba</button>
                </div>
              )}
            </Card>
          </div>

          <Card title="Plantillas aprobadas" subtitle="Sincronizadas desde tu WABA" action={<button className="btn btn-sm" type="button" onClick={() => templates.refetch()} disabled={!data.connected}><RefreshCw size={12} /> Actualizar</button>}>
            {!data.connected ? <EmptyState title="Requiere cuenta conectada" description="Las plantillas se consultan desde la API oficial de Meta tras la conexiÃ³n." /> : templates.isLoading ? <LoadingState /> : templates.isError ? (
              <Notice>No se pudieron obtener las plantillas. Verifica el token y los permisos de la cuenta.</Notice>
            ) : !templates.data?.length ? (
              <EmptyState title="Sin plantillas aprobadas" description="Crea y aprueba plantillas en el Administrador de WhatsApp de Meta para iniciar conversaciones fuera de la ventana de 24 horas." />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Nombre</th><th>Idioma</th><th>CategorÃ­a</th><th>Estado</th></tr></thead>
                  <tbody>
                    {templates.data.map((template: any, index: number) => (
                      <tr key={template.id ?? index}>
                        <td style={{ fontWeight: 600 }}>{template.name}</td>
                        <td>{template.language ?? 'â€”'}</td>
                        <td>{template.category ?? 'â€”'}</td>
                        <td><Pill color={template.status === 'APPROVED' ? 'green' : 'orange'}>{template.status ?? 'UNKNOWN'}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {qrOpen ? (
        <Modal title="QR de conexiÃ³n oficial (Meta)" subtitle="Escanea este QR para abrir el Embedded Signup oficial de WhatsApp Cloud API" onClose={() => setQrOpen(false)}>
          <Notice>
            Este QR abre el flujo oficial de Meta (WhatsApp Business Cloud API). No es WhatsApp Web ni una sesiÃ³n no oficial. AsegÃºrate de que la URL de redirecciÃ³n estÃ© autorizada en Meta.
          </Notice>
          <div style={{ display: 'grid', justifyItems: 'center', gap: 12, padding: '10px 0' }}>
            {qrDataUrl ? <img src={qrDataUrl} alt="QR conexiÃ³n Meta WhatsApp" style={{ width: 280, height: 280, borderRadius: 12, background: '#fff', padding: 8 }} /> : null}
            <div style={{ fontSize: 12, color: 'var(--muted)', wordBreak: 'break-all', textAlign: 'center' }}>{buildEmbeddedSignupUrl() || ''}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button className="btn btn-primary" type="button" onClick={launchEmbeddedSignup}>Abrir conexiÃ³n oficial</button>
              <button className="btn" type="button" onClick={() => { const url = buildEmbeddedSignupUrl(); if (url) { navigator.clipboard?.writeText(url); notify('Enlace copiado', 'success'); } }}>Copiar enlace</button>
            </div>
          </div>
        </Modal>
      ) : null}

      {connectOpen ? (
        <Modal title="Conectar WhatsApp Business" subtitle="Pega los datos devueltos por el Embedded Signup de Meta" onClose={() => setConnectOpen(false)}>
          <Notice>
            Tu nÃºmero se escribe dentro de la ventana de Meta (formato <strong>59174802556</strong>, sin + ni espacios) y Meta envÃ­a el cÃ³digo a tu WhatsApp Business. AquÃ­ solo se pegan los datos que Meta devuelve; WABA ID y Phone Number ID se llenan automÃ¡ticamente. El token se guarda cifrado en el servidor.
          </Notice>
          <form className="form-grid" style={{ marginTop: 14 }} onSubmit={(event) => { event.preventDefault(); connect.mutate(); }}>
            <Field label="CÃ³digo de autorizaciÃ³n" full>
              <input className="input" required minLength={10} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} placeholder="CÃ³digo del Embedded Signup" />
            </Field>
            <Field label="WABA ID" help="Se llena solo; si no aparece, el servidor lo obtiene del token.">
              <input className="input" value={form.wabaId} onChange={(event) => setForm({ ...form, wabaId: event.target.value })} placeholder="Se completa automÃ¡ticamente" />
            </Field>
            <Field label="Phone Number ID" help="Meta a veces no lo devuelve en coexistencia; el servidor lo descubre.">
              <input className="input" value={form.phoneNumberId} onChange={(event) => setForm({ ...form, phoneNumberId: event.target.value })} placeholder="Se completa automÃ¡ticamente" />
            </Field>
            <Field label="Nombre visible" full>
              <input className="input" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} placeholder="Nombre de tu negocio" />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" type="button" onClick={() => setConnectOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={connect.isPending}>{connect.isPending ? 'Conectandoâ€¦' : 'Conectar cuenta'}</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {testOpen ? (
        <Modal title="Mensaje de prueba" subtitle="Se envÃ­a realmente a travÃ©s de WhatsApp Cloud API" onClose={() => setTestOpen(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); testSend.mutate(); }}>
            <Field label="Phone Number ID" full>
              <input className="input" required value={testForm.phoneNumberId} onChange={(event) => setTestForm({ ...testForm, phoneNumberId: event.target.value })} />
            </Field>
            <Field label="Destinatario (E.164)" full>
              <input className="input" required value={testForm.to} onChange={(event) => setTestForm({ ...testForm, to: event.target.value })} placeholder="+59171234567" />
            </Field>
            <Field label="Mensaje" full help="Fuera de la ventana de 24 h debe usarse una plantilla aprobada.">
              <textarea className="input" required rows={3} value={testForm.message} onChange={(event) => setTestForm({ ...testForm, message: event.target.value })} />
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" type="button" onClick={() => setTestOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={testSend.isPending}><Send size={13} /> {testSend.isPending ? 'Enviandoâ€¦' : 'Enviar'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}

/* -------------------------------- Equipo -------------------------------- */

export function TeamModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [form, setForm] = useState({ email: '', fullName: '', password: '', role: 'agent' });
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<any[]>('/users') });
  const team = useQuery({ queryKey: ['team'], queryFn: () => api.get<any[]>('/team') });

  const invite = useMutation({
    mutationFn: () => api.post('/users', form),
    onSuccess: () => {
      setInviteOpen(false);
      setForm({ email: '', fullName: '', password: '', role: 'agent' });
      notify('Usuario creado', 'success');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['team'] });
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const role = useMutation({
    mutationFn: ({ id, role: value }: { id: string; role: string }) => api.patch(`/users/${id}/role`, { role: value }),
    onSuccess: () => { notify('Rol actualizado', 'success'); queryClient.invalidateQueries({ queryKey: ['team'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const members = team.data ?? users.data ?? [];

  return (
    <>
      <PageHeading
        eyebrow="Accesos"
        title="Usuarios y equipo"
        description="Gestiona los miembros de tu espacio de trabajo y sus roles: admin, supervisor o agente."
        actions={<button className="btn btn-primary" type="button" onClick={() => setInviteOpen(true)}><UserCog size={14} /> Invitar usuario</button>}
      />
      <Card title="Miembros del equipo" subtitle={team.isError && users.isError ? 'No se pudo consultar el equipo' : `${members.length} usuarios en este espacio de trabajo`}>
        {team.isLoading && users.isLoading ? <LoadingState /> : team.isError && users.isError ? (
          <EmptyState
            title="No se pudo cargar el equipo"
            description="Comprueba tu conexiÃ³n e intÃ©ntalo de nuevo."
            action={<button className="btn btn-sm" type="button" onClick={() => { team.refetch(); users.refetch(); }}>Reintentar</button>}
          />
        ) : !members.length ? (
          <EmptyState title="Sin miembros" description="Crea el primer usuario de tu equipo." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Usuario</th><th>Correo</th><th>Rol</th><th>Estado</th></tr></thead>
              <tbody>
                {members.map((member: any) => (
                  <tr key={member.id}>
                    <td style={{ fontWeight: 600 }}>{member.fullName ?? 'Sin nombre'}</td>
                    <td>{member.email}</td>
                    <td>
                      <select
                        className="select"
                        value={member.role ?? 'agent'}
                        disabled={role.isPending}
                        onChange={(event) => role.mutate({ id: member.id, role: event.target.value })}
                      >
                        <option value="admin">Admin</option>
                        <option value="supervisor">Supervisor</option>
                        <option value="agent">Agente</option>
                      </select>
                    </td>
                    <td><Pill color={member.status === 'active' ? 'green' : 'orange'}>{member.status ?? 'activo'}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {inviteOpen ? (
        <Modal title="Invitar usuario" subtitle="Crea una cuenta con contraseÃ±a dentro de tu espacio" onClose={() => setInviteOpen(false)}>
          <form className="form-grid" onSubmit={(event) => { event.preventDefault(); invite.mutate(); }}>
            <Field label="Nombre completo" full><input className="input" required minLength={2} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} /></Field>
            <Field label="Correo electrÃ³nico" full><input className="input" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
            <Field label="ContraseÃ±a temporal" full><input className="input" type="password" required minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></Field>
            <Field label="Rol" full>
              <select className="select" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                <option value="admin">Admin</option>
                <option value="supervisor">Supervisor</option>
                <option value="agent">Agente</option>
              </select>
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" type="button" onClick={() => setInviteOpen(false)}>Cancelar</button>
              <button className="btn btn-primary" type="submit" disabled={invite.isPending}>{invite.isPending ? 'Creandoâ€¦' : 'Crear usuario'}</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}

/* ----------------------------- ConfiguraciÃ³n ---------------------------- */

/* ------------------------------ Agente IA ------------------------------ */

type AiAgentConfig = {
  enabled?: boolean;
  name?: string;
  businessName?: string | null;
  businessDescription?: string | null;
  salesGoal?: string | null;
  tone?: string;
  language?: string;
  instructions?: string | null;
  welcomeMessage?: string | null;
  fallbackMessage?: string | null;
  handoffMessage?: string | null;
  autoReplyEnabled?: boolean;
  replyToFirstMessageOnly?: boolean;
  requireOptIn?: boolean;
  stopKeywords?: string[];
  handoffKeywords?: string[];
  allowedMediaIds?: string[];
  catalog?: Array<{ name: string; description?: string; price?: string | number; currency?: string; mediaId?: string; url?: string }>;
  model?: string | null;
  temperature?: number;
  maxRepliesPerConversation?: number;
};

export function AiAgentModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const config = useQuery({ queryKey: ['ai-agent-config'], queryFn: () => api.get<AiAgentConfig>('/ai-agent/config') });
  const media = useQuery({ queryKey: ['media'], queryFn: () => api.get<any[]>('/media') });
  const [form, setForm] = useState<AiAgentConfig>({
    enabled: false,
    name: 'Agente de ventas IA',
    businessName: '',
    businessDescription: '',
    salesGoal: '',
    tone: 'amable y profesional',
    language: 'es',
    instructions: '',
    welcomeMessage: '',
    fallbackMessage: 'Gracias por escribirnos. Â¿QuÃ© producto te interesa?',
    handoffMessage: 'Claro, te conecto con un asesor humano en breve.',
    autoReplyEnabled: true,
    replyToFirstMessageOnly: false,
    requireOptIn: false,
    stopKeywords: ['stop', 'baja', 'salir', 'cancelar'],
    handoffKeywords: ['humano', 'asesor', 'persona', 'agente'],
    allowedMediaIds: [],
    catalog: [],
    model: '',
    temperature: 30,
    maxRepliesPerConversation: 50,
  });
  const [catalogText, setCatalogText] = useState('[]');

  useEffect(() => {
    if (!config.data) return;
    const next: AiAgentConfig = {
      ...form,
      ...config.data,
      businessName: config.data.businessName ?? '',
      businessDescription: config.data.businessDescription ?? '',
      salesGoal: config.data.salesGoal ?? '',
      instructions: config.data.instructions ?? '',
      welcomeMessage: config.data.welcomeMessage ?? '',
      fallbackMessage: config.data.fallbackMessage ?? 'Gracias por escribirnos. Â¿QuÃ© producto te interesa?',
      handoffMessage: config.data.handoffMessage ?? 'Claro, te conecto con un asesor humano en breve.',
      model: config.data.model ?? '',
      stopKeywords: Array.isArray(config.data.stopKeywords) ? config.data.stopKeywords : [],
      handoffKeywords: Array.isArray(config.data.handoffKeywords) ? config.data.handoffKeywords : [],
      allowedMediaIds: Array.isArray(config.data.allowedMediaIds) ? config.data.allowedMediaIds : [],
      catalog: Array.isArray(config.data.catalog) ? config.data.catalog : [],
    };
    setForm(next);
    setCatalogText(JSON.stringify(Array.isArray(next.catalog) ? next.catalog : [], null, 2));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.data]);

  const [previewInput, setPreviewInput] = useState('Hola, quiero informaciÃ³n de sus productos');
  const [previewResult, setPreviewResult] = useState<any>(null);
  const previewAgent = useMutation({
    mutationFn: () => api.post<any>('/ai-agent/preview', { message: previewInput }),
    onSuccess: (data) => setPreviewResult(data),
    onError: (error: Error) => notify(error.message, 'error'),
  });
  const save = useMutation({
    mutationFn: () => {
      let catalog: any[] = Array.isArray(form.catalog) ? form.catalog : [];
      try {
        const parsed = JSON.parse(catalogText || '[]');
        if (Array.isArray(parsed)) catalog = parsed;
      } catch {
        throw new Error('El catÃ¡logo JSON no es vÃ¡lido');
      }
      return api.put('/ai-agent/config', {
        ...form,
        temperature: Number(form.temperature ?? 30),
        maxRepliesPerConversation: Number(form.maxRepliesPerConversation ?? 50),
        stopKeywords: (form.stopKeywords ?? []).map((s) => String(s).trim()).filter(Boolean),
        handoffKeywords: (form.handoffKeywords ?? []).map((s) => String(s).trim()).filter(Boolean),
        allowedMediaIds: form.allowedMediaIds ?? [],
        catalog,
      });
    },
    onSuccess: () => { notify('ConfiguraciÃ³n del agente guardada', 'success'); queryClient.invalidateQueries({ queryKey: ['ai-agent-config'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const mediaItems = Array.isArray(media.data) ? media.data : [];

  return (
    <>
      <PageHeading
        eyebrow="Ventas automÃ¡ticas"
        title="Agente IA de WhatsApp"
        description="Responde mensajes 24/7, vende por WhatsApp y puede enviar texto, imÃ¡genes, videos, audios, archivos y PDF usando tus medios."
        actions={<button className="btn btn-primary" onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? 'Guardando...' : 'Guardar configuraciÃ³n'}</button>}
      />

      <Notice>
        El agente responde automÃ¡ticamente a mensajes entrantes de WhatsApp (ventana de 24 horas de Meta). Para conectar WhatsApp usa la conexiÃ³n oficial Meta Cloud API (Embedded Signup), no WhatsApp Web/QR no oficial.
      </Notice>

      <div className="grid-2">
        <Card title="Estado y comportamiento" subtitle="Activa el agente y define cÃ³mo debe responder.">
          {config.isLoading ? <LoadingState label="Cargando configuraciÃ³n..." /> : (
            <div className="form-grid">
              <Field label="Agente activo">
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={Boolean(form.enabled)} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                  Habilitar agente IA
                </label>
              </Field>
              <Field label="Auto-responder">
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={Boolean(form.autoReplyEnabled)} onChange={(e) => setForm({ ...form, autoReplyEnabled: e.target.checked })} />
                  Responder automÃ¡ticamente 24/7
                </label>
              </Field>
              <Field label="Nombre del agente">
                <input className="input" value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>

              <Field label="Tono">
                <input className="input" value={form.tone ?? ''} onChange={(e) => setForm({ ...form, tone: e.target.value })} placeholder="amable y profesional" />
              </Field>
              <Field label="Modelo (opcional)" help="Si estÃ¡ vacÃ­o usa el modelo configurado en el servidor.">
                <input className="input" value={form.model ?? ''} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="gpt-4o-mini" />
              </Field>
              <Field label="MÃ¡x. respuestas por conversaciÃ³n">
                <input className="input" type="number" min={1} max={500} value={form.maxRepliesPerConversation ?? 50} onChange={(e) => setForm({ ...form, maxRepliesPerConversation: Number(e.target.value) })} />
              </Field>
              <Field label="Temperatura (0-100)">
                <input className="input" type="number" min={0} max={100} value={form.temperature ?? 30} onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })} />
              </Field>
              <Field label="Reglas">
                <div style={{ display: 'grid', gap: 8 }}>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={Boolean(form.replyToFirstMessageOnly)} onChange={(e) => setForm({ ...form, replyToFirstMessageOnly: e.target.checked })} />Responder solo primer mensaje</label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={Boolean(form.requireOptIn)} onChange={(e) => setForm({ ...form, requireOptIn: e.target.checked })} />Exigir opt-in antes de vender</label>
                </div>
              </Field>
              <Field label="Palabras para derivar a humano (coma)" full>
                <input className="input" value={(form.handoffKeywords ?? []).join(', ')} onChange={(e) => setForm({ ...form, handoffKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />
              </Field>
            </div>
          )}
        </Card>

        <Card title="Conocimiento de ventas" subtitle="InformaciÃ³n que usa el agente para vender.">
          <div className="form-grid">
            <Field label="Nombre del negocio">
              <input className="input" value={form.businessName ?? ''} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
            </Field>
            <Field label="Objetivo de venta">
              <input className="input" value={form.salesGoal ?? ''} onChange={(e) => setForm({ ...form, salesGoal: e.target.value })} placeholder="Cerrar ventas, agendar llamadas, etc." />
            </Field>
            <Field label="DescripciÃ³n del negocio" full>
              <textarea className="textarea" rows={4} value={form.businessDescription ?? ''} onChange={(e) => setForm({ ...form, businessDescription: e.target.value })} />
            </Field>
            <Field label="Instrucciones del agente" full>
              <textarea className="textarea" rows={5} value={form.instructions ?? ''} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="QuÃ© vender, precios, objeciones, cuÃ¡ndo derivar a humano..." />
            </Field>
            <Field label="Mensaje de bienvenida" full>
              <textarea className="textarea" rows={2} value={form.welcomeMessage ?? ''} onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })} />
            </Field>
            <Field label="Mensaje fallback" full>
              <textarea className="textarea" rows={2} value={form.fallbackMessage ?? ''} onChange={(e) => setForm({ ...form, fallbackMessage: e.target.value })} />
            </Field>
            <Field label="Mensaje de derivaciÃ³n a humano" full>
              <textarea className="textarea" rows={2} value={form.handoffMessage ?? ''} onChange={(e) => setForm({ ...form, handoffMessage: e.target.value })} />
            </Field>
          </div>
        </Card>
      </div>

      <div className="grid-2" style={{ marginTop: 18 }}>
        <Card title="Medios permitidos" subtitle="Selecciona archivos que el agente puede enviar (imagen, video, audio, PDF/documento).">
          {media.isLoading ? <LoadingState label="Cargando medios..." /> : mediaItems.length === 0 ? <EmptyState title="Sin medios" description="Sube archivos en 'Archivos multimedia' y luego selecciÃ³nalos aquÃ­." /> : (
            <div style={{ display: 'grid', gap: 8, maxHeight: 320, overflow: 'auto' }}>
              {mediaItems.map((m: any) => {
                const checked = (form.allowedMediaIds ?? []).includes(m.id);
                return (
                  <label key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                    <input type="checkbox" checked={checked} onChange={(e) => {
                      const ids = new Set(form.allowedMediaIds ?? []);
                      if (e.target.checked) ids.add(m.id); else ids.delete(m.id);
                      setForm({ ...form, allowedMediaIds: Array.from(ids) });
                    }} />
                    <div>
                      <div style={{ fontWeight: 600 }}>{m.filename || m.id}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{m.kind || 'archivo'} Â· {m.mimeType || ''}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="CatÃ¡logo (JSON)" subtitle="Productos/servicios que el agente puede ofrecer. Puedes incluir mediaId.">
          <textarea className="textarea" rows={16} value={catalogText} onChange={(e) => setCatalogText(e.target.value)} />
          <div className="field-help">Ejemplo: {'[{"name":"Plan Pro","price":"99","currency":"BOB","description":"Incluye soporte","mediaId":"uuid-opcional"}]'}</div>


      <Card title="Probar agente (simulaciÃ³n)" subtitle="Simula un mensaje de cliente. No envÃ­a nada a WhatsApp.">
        <div className="form-grid">
          <Field label="Mensaje de prueba" full>
            <textarea className="textarea" rows={3} value={previewInput} onChange={(e) => setPreviewInput(e.target.value)} />
          </Field>
          <div className="full" style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
            <button className="btn" type="button" onClick={() => previewAgent.mutate()} disabled={previewAgent.isPending || !previewInput.trim()}>{previewAgent.isPending ? 'Probando...' : 'Probar respuesta'}</button>
          </div>
          {previewResult ? (
            <div className="full glass-subtle" style={{ padding: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{previewResult.note}</div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}><strong>Respuesta:</strong> {previewResult?.decision?.reply || 'â€”'}</div>
              {Array.isArray(previewResult?.decision?.actions) && previewResult.decision.actions.length ? (
                <div style={{ marginTop: 8, fontSize: 12 }}><strong>Acciones:</strong> {previewResult.decision.actions.map((a:any,i:number)=> (i+1)+'. '+a.type+(a.mediaId? ' ('+a.mediaId+')':'')).join(' | ')}</div>
              ) : null}
            </div>
          ) : null}
        </div>
      </Card>        </Card>
      </div>
    </>
  );
}


/* ------------------------------ Productos IA --------------------------- */

type Product = { id: string; name: string; sku?: string | null; description?: string | null; details?: string | null; price?: string | null; currency?: string; active?: boolean; aiEnabled?: boolean; mediaIds?: string[] };

export function ProductsModule() {
  const { notify } = useToast();
  const qc = useQueryClient();
  const productsQ = useQuery({ queryKey: ['products'], queryFn: () => api.get<Product[]>('/products') });
  const mediaQ = useQuery({ queryKey: ['media'], queryFn: () => api.get<any[]>('/media') });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<any>({ name: '', sku: '', description: '', details: '', price: '', currency: 'BOB', active: true, aiEnabled: true, mediaIds: [] });

  const reset = () => { setEditing(null); setForm({ name: '', sku: '', description: '', details: '', price: '', currency: 'BOB', active: true, aiEnabled: true, mediaIds: [] }); };
  const save = useMutation({
    mutationFn: () => editing ? api.patch(`/products/${editing.id}`, form) : api.post('/products', form),
    onSuccess: () => { notify('Producto guardado', 'success'); qc.invalidateQueries({ queryKey: ['products'] }); setOpen(false); reset(); },
    onError: (e: Error) => notify(e.message, 'error'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/products/${id}`),
    onSuccess: () => { notify('Producto eliminado', 'success'); qc.invalidateQueries({ queryKey: ['products'] }); },
    onError: (e: Error) => notify(e.message, 'error'),
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const up: any = await api.upload('/media', file, { kind: file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'document' });
      return up;
    },
    onSuccess: (up: any) => { qc.invalidateQueries({ queryKey: ['media'] }); setForm((f: any) => ({ ...f, mediaIds: Array.from(new Set([...(f.mediaIds || []), up.id])) })); notify('Archivo cargado y asociado al producto', 'success'); },
    onError: (e: Error) => notify(e.message, 'error'),
  });

  const items = Array.isArray(productsQ.data) ? productsQ.data : [];
  const mediaItems = Array.isArray(mediaQ.data) ? mediaQ.data : [];
  const words = String(form.details || '').trim() ? String(form.details || '').trim().split(/\s+/).length : 0;

  return (
    <>
      <PageHeading eyebrow="CatÃ¡logo para IA" title="Productos" description="Carga productos con imÃ¡genes, videos, PDF y detalles largos para que el agente IA los use al vender por WhatsApp." actions={<button className="btn btn-primary" onClick={() => { reset(); setOpen(true); }}>Nuevo producto</button>} />
      <Notice>El agente IA usa los productos activos marcados como â€œUsar en IAâ€. Puedes cargar medios (imagen/video/PDF) y asociarlos al producto. El campo detalles admite mÃ¡s de 10.000 palabras.</Notice>
      <Card title="Productos" subtitle={productsQ.isLoading ? 'Cargando...' : `${items.length} producto(s)`}>
        {productsQ.isLoading ? <LoadingState label="Cargando productos..." /> : items.length === 0 ? <EmptyState title="Sin productos" description="Crea un producto para que el agente IA tenga catÃ¡logo real." action={<button className="btn btn-primary" onClick={() => { reset(); setOpen(true); }}>Crear producto</button>} /> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Nombre</th><th>Precio</th><th>Medios</th><th>IA</th><th>Estado</th><th></th></tr></thead><tbody>
            {items.map((p) => (
              <tr key={p.id}>
                <td><div style={{ fontWeight: 600 }}>{p.name}</div><div style={{ color: 'var(--muted)', fontSize: 12 }}>{p.sku || 'â€”'}</div></td>
                <td>{p.price ? `${p.price} ${p.currency || ''}` : 'â€”'}</td>
                <td>{Array.isArray(p.mediaIds) ? p.mediaIds.length : 0}</td>
                <td><Pill color={p.aiEnabled ? 'green' : 'gray'}>{p.aiEnabled ? 'SÃ­' : 'No'}</Pill></td>
                <td><Pill color={p.active ? 'blue' : 'gray'}>{p.active ? 'Activo' : 'Inactivo'}</Pill></td>
                <td style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-sm" onClick={() => { setEditing(p); setForm({ name: p.name||'', sku: p.sku||'', description: p.description||'', details: p.details||'', price: p.price||'', currency: p.currency||'BOB', active: p.active!==false, aiEnabled: p.aiEnabled!==false, mediaIds: p.mediaIds||[] }); setOpen(true); }}>Editar</button>
                  <button className="btn btn-sm" onClick={() => { if (confirm('Â¿Eliminar producto?')) remove.mutate(p.id); }}>Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </Card>

      {open ? (
        <Modal title={editing ? 'Editar producto' : 'Nuevo producto'} subtitle="InformaciÃ³n y medios que el agente IA puede usar para vender." onClose={() => { setOpen(false); reset(); }} width={980}>
          <div className="form-grid">
            <Field label="Nombre"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="SKU"><input className="input" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></Field>
            <Field label="Precio"><input className="input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
            <Field label="Moneda"><input className="input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} /></Field>
            <Field label="DescripciÃ³n corta" full><textarea className="textarea" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <Field label={`Detalles largos para IA (${words.toLocaleString()} palabras)`} full help="Pega aquÃ­ ficha completa, beneficios, objeciones, polÃ­ticas, FAQs, etc. (soporta mÃ¡s de 10.000 palabras).">
              <textarea className="textarea" rows={14} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
            </Field>
            <Field label="Opciones">
              <div style={{ display: 'grid', gap: 8 }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />Producto activo</label>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!form.aiEnabled} onChange={(e) => setForm({ ...form, aiEnabled: e.target.checked })} />Usar en agente IA</label>
              </div>
            </Field>
            <Field label="Cargar archivo (imagen/video/PDF)" help="Se sube a Archivos multimedia y se asocia a este producto.">
              <input className="input" type="file" accept="image/*,video/*,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.currentTarget.value=''; }} />
            </Field>
            <Field label="Medios asociados al producto" full>
              <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 10, padding: 10 }}>
                {mediaItems.length === 0 ? <div style={{ color: 'var(--muted)' }}>No hay medios cargados todavÃ­a.</div> : mediaItems.map((m: any) => {
                  const checked = (form.mediaIds || []).includes(m.id);
                  return <label key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <input type="checkbox" checked={checked} onChange={(e) => {
                      const ids = new Set(form.mediaIds || []);
                      if (e.target.checked) ids.add(m.id); else ids.delete(m.id);
                      setForm({ ...form, mediaIds: Array.from(ids) });
                    }} />
                    <div><div style={{ fontWeight: 600 }}>{m.filename || m.id}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{m.kind || 'archivo'} Â· {m.mimeType || ''}</div></div>
                  </label>;
                })}
              </div>
            </Field>
            <div className="full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" type="button" onClick={() => { setOpen(false); reset(); }}>Cancelar</button>
              <button className="btn btn-primary" type="button" disabled={save.isPending || !String(form.name || '').trim()} onClick={() => save.mutate()}>{save.isPending ? 'Guardando...' : 'Guardar producto'}</button>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
export function SettingsModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api.get<AuthUser>('/auth/me') });
  const status = useQuery({ queryKey: ['whatsapp-status'], queryFn: () => api.get<WaStatus>('/whatsapp/status') });
  const [preferredCountry, setPreferredCountry] = useState('BO');
  const [preferredCurrency, setPreferredCurrency] = useState('BOB');
  const [preferredLanguage, setPreferredLanguage] = useState<'es' | 'en' | 'pt' | 'fr'>('es');
  const [countryQuery, setCountryQuery] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [openAiApiKey, setOpenAiApiKey] = useState('');
  const [openAiModel, setOpenAiModel] = useState('');
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [generatedWebhookToken, setGeneratedWebhookToken] = useState('');
  const integrations = useQuery({
    queryKey: ['integration-settings'],
    queryFn: () => api.get<IntegrationSettings>('/integrations/settings'),
  });
  const isWorkspaceAdmin = Boolean(me.data?.isSuperAdmin || me.data?.role === 'admin');

  useEffect(() => {
    if (!me.data) return;
    setPreferredCountry(me.data.preferredCountry);
    setPreferredCurrency(me.data.preferredCurrency);
    const lang = (me.data as any).preferredLanguage || 'es';
    setPreferredLanguage(lang);
    document.documentElement.lang = lang;
    window.localStorage.setItem('sr-lang', lang);
  }, [me.data?.preferredCountry, me.data?.preferredCurrency, (me.data as any)?.preferredLanguage]);

  const savePreferences = useMutation({
    mutationFn: () => api.put<{ preferredCountry: string; preferredCurrency: string; preferredLanguage: 'es' | 'en' | 'pt' | 'fr' }>('/auth/preferences', {
      preferredCountry,
      preferredCurrency,
      preferredLanguage,
    }),
    onSuccess: (preferences) => {
      queryClient.setQueryData<AuthUser>(['me'], (current) => current ? { ...current, ...preferences } : current);
      const lang = (preferences as any).preferredLanguage || preferredLanguage || 'es';
      document.documentElement.lang = lang;
      window.localStorage.setItem('sr-lang', lang);
      notify('Preferencias guardadas', 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  useEffect(() => {
    if (integrations.data?.openAi.model) setOpenAiModel(integrations.data.openAi.model);
  }, [integrations.data?.openAi.model]);

  const rotateWebhookToken = useMutation({
    mutationFn: () => api.post<{ token: string; callbackUrl: string }>('/integrations/meta/webhook-token'),
    onSuccess: (result) => {
      setGeneratedWebhookToken(result.token);
      queryClient.invalidateQueries({ queryKey: ['integration-settings'] });
      notify('Token de verificaciÃ³n generado. CÃ³pialo ahora; no se volverÃ¡ a mostrar.', 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const saveMetaSecret = useMutation({
    mutationFn: () => api.put('/integrations/meta/app-secret', { appSecret: metaAppSecret }),
    onSuccess: () => {
      setMetaAppSecret('');
      queryClient.invalidateQueries({ queryKey: ['integration-settings'] });
      notify('App Secret de Meta guardado de forma cifrada', 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const loadOpenAiModels = useMutation({
    mutationFn: () => api.post<string[]>('/integrations/openai/models', {
      ...(openAiApiKey.trim() ? { apiKey: openAiApiKey.trim() } : {}),
    }),
    onSuccess: (models) => {
      setAvailableModels(models);
      if (!models.includes(openAiModel)) setOpenAiModel('');
      notify(`${models.length} modelos GPT disponibles`, 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const saveOpenAi = useMutation({
    mutationFn: () => api.put<IntegrationSettings['openAi']>('/integrations/openai', {
      ...(openAiApiKey.trim() ? { apiKey: openAiApiKey.trim() } : {}),
      model: openAiModel,
    }),
    onSuccess: () => {
      setOpenAiApiKey('');
      queryClient.invalidateQueries({ queryKey: ['integration-settings'] });
      notify('ConfiguraciÃ³n de OpenAI guardada', 'success');
    },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(`${label} copiado`, 'success');
    } catch {
      notify('No se pudo copiar. Selecciona y copia el texto manualmente.', 'error');
    }
  };

  const preferencesChanged = Boolean(me.data && (
    preferredCountry !== me.data.preferredCountry || preferredCurrency !== me.data.preferredCurrency || preferredLanguage !== (((me.data as any).preferredLanguage) || 'es')
  ));

  if (me.isLoading) return <LoadingState />;

  return (
    <>
      <PageHeading eyebrow="Espacio de trabajo" title="ConfiguraciÃ³n" description="Personaliza tu ubicaciÃ³n y moneda, y consulta la informaciÃ³n de tu empresa." />
      <div className="settings-grid">
        <Card title="Preferencias regionales" subtitle="ConfiguraciÃ³n personal de tu cuenta" className="settings-card">
          {me.data ? (
            <form
              className="settings-preferences"
              onSubmit={(event) => {
                event.preventDefault();
                savePreferences.mutate();
              }}
            >
              <div className="settings-card-intro">
                <span className="settings-icon"><Globe2 size={18} /></span>
                <div>
                  <strong>Tu regiÃ³n, a tu manera</strong>
                  <p>El paÃ­s y la moneda son preferencias individuales; no cambian la configuraciÃ³n de otros usuarios.</p>
                </div>
              </div>
              <div className="settings-locale-fields">
                <Field label="País">
                  <input
                    className="input"
                    placeholder="Buscar país..."
                    value={countryQuery}
                    onChange={(event) => setCountryQuery(event.target.value)}
                    style={{ marginBottom: 8 }}
                  />
                  <select
                    className="select"
                    value={preferredCountry}
                    onChange={(event) => {
                      const country = AMERICAN_COUNTRIES.find((item) => item.code === event.target.value);
                      if (!country) return;
                      setPreferredCountry(country.code);
                      setPreferredCurrency(country.defaultCurrency);
                    }}
                  >
                    {['Norteamérica', 'Centroamérica', 'Caribe', 'Sudamérica'].map((region) => {
                      const q = countryQuery.trim().toLowerCase();
                      const items = AMERICAN_COUNTRIES
                        .filter((country) => country.region === region)
                        .filter((country) => !q || country.name.toLowerCase().includes(q) || country.code.toLowerCase().includes(q));
                      if (!items.length) return null;
                      return (
                        <optgroup key={region} label={region}>
                          {items.map((country) => (
                            <option key={country.code} value={country.code}>{country.name}</option>
                          ))}
                        </optgroup>
                      );
                    })}
                    {(() => {
                      const q = countryQuery.trim().toLowerCase();
                      const hasAny = !q || AMERICAN_COUNTRIES.some((country) => country.name.toLowerCase().includes(q) || country.code.toLowerCase().includes(q));
                      return hasAny ? null : <option value="" disabled>No se encontraron países</option>;
                    })()}
                  </select>
                </Field>
                <Field label="Moneda local">
                  <select className="select" value={preferredCurrency} onChange={(event) => setPreferredCurrency(event.target.value)}>
                    {AMERICAN_CURRENCIES.map((currency) => (
                      <option key={currency.code} value={currency.code}>{currency.code} Â· {currency.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="settings-preference-note">
                <MapPin size={14} />
                <span>La moneda se usa como valor predeterminado para tus nuevos movimientos. Los reportes separan monedas y no hacen conversiones automÃ¡ticas.</span>
              </div>
              <div className="settings-save-row">
                <span className="settings-saved-state">
                  {preferencesChanged ? 'Tienes cambios sin guardar' : 'Preferencias guardadas'}
                </span>
                <button className="btn btn-primary" type="submit" disabled={!preferencesChanged || savePreferences.isPending}>
                  <Check size={14} /> {savePreferences.isPending ? 'Guardandoâ€¦' : 'Guardar preferencias'}
                </button>
              </div>
            </form>
          ) : (
            <Notice>{me.error instanceof Error ? me.error.message : 'No se pudo cargar tu cuenta.'}</Notice>
          )}
        </Card>

        <Card title="Idioma" subtitle="Cambia el idioma de tu cuenta" className="settings-card">
          {me.data ? (
            <div className="settings-preferences">
              <div className="settings-card-intro">
                <span className="settings-icon"><Globe2 size={18} /></span>
                <div>
                  <strong>Idioma de la interfaz</strong>
                  <p>Selecciona tu idioma preferido. Se guarda en tu perfil.</p>
                </div>
              </div>
              <div className="settings-locale-fields">
                <Field label="Idioma">
                  <select className="select" value={preferredLanguage} onChange={(event) => setPreferredLanguage(event.target.value as 'es' | 'en' | 'pt' | 'fr')}>
                    <option value="es">Español</option>
                    <option value="en">English</option>
                    <option value="pt">Português</option>
                    <option value="fr">Français</option>
                  </select>
                </Field>
              </div>
              <div className="settings-save-row">
                <span className="settings-saved-state">
                  {preferredLanguage !== (((me.data as any).preferredLanguage) || 'es') ? 'Tienes cambios sin guardar' : 'Idioma guardado'}
                </span>
                <button className="btn btn-primary" type="button" onClick={() => savePreferences.mutate()} disabled={savePreferences.isPending || !preferencesChanged}>
                  <Check size={14} /> {savePreferences.isPending ? 'Guardando...' : 'Guardar idioma'}
                </button>
              </div>
            </div>
          ) : null}
        </Card>

        <Card title="Datos de la empresa" subtitle="InformaciÃ³n de tu espacio de trabajo" className="settings-card">
          {me.data ? (
            <div className="settings-company-list">
              {[
                { label: 'Empresa', value: me.data.tenant?.name ?? 'Sin espacio de trabajo' },
                { label: 'Identificador', value: me.data.tenant?.slug ?? 'â€”' },
                { label: 'Moneda de empresa', value: me.data.tenant?.currency ?? 'â€”' },
                { label: 'Usuario', value: me.data.fullName },
                { label: 'Correo', value: me.data.email },
                { label: 'Rol', value: me.data.role },
              ].map((item) => (
                <div key={item.label} className="settings-company-row">
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          ) : <Notice>No se pudo cargar la informaciÃ³n del espacio de trabajo.</Notice>}
        </Card>

        <Card title="IntegraciÃ³n y seguridad" subtitle="Estado actual de la plataforma" className="settings-card settings-security-card">
          {[
            { icon: ShieldCheck, label: 'Aislamiento de empresa', value: 'Activo', ok: true },
            {
              icon: MessageCircle,
              label: 'WhatsApp Cloud API',
              value: status.isLoading ? 'Verificando' : status.isError ? 'No disponible' : status.data?.connected ? 'Conectado' : 'Sin conectar',
              ok: Boolean(status.data?.connected),
            },
            { icon: Settings, label: 'Cifrado de tokens', value: 'AES-256-GCM', ok: true },
            { icon: CreditCard, label: 'Almacenamiento mÃ¡ximo', value: `${STORAGE_MAX_LABEL} por archivo`, ok: true },
          ].map((item) => (
            <div key={item.label} className="settings-status-card">
              <span className={`settings-status-icon${item.ok ? ' is-ok' : ''}`}><item.icon size={16} /></span>
              <span className="settings-status-label">{item.label}</span>
              <Pill color={item.ok ? 'green' : 'orange'}>{item.value}</Pill>
            </div>
          ))}
          <div className="settings-security-note">
            Las credenciales guardadas en el espacio de trabajo se cifran y nunca se vuelven a mostrar.
          </div>
        </Card>

        <Card title="Webhook de Meta" subtitle="Recibe eventos de WhatsApp directamente en este espacio de trabajo" className="settings-card settings-integration-card">
          {integrations.data ? (
            <div className="settings-integration-content">
              <div className="settings-card-intro">
                <span className="settings-icon"><MessageCircle size={18} /></span>
                <div>
                  <strong>Conecta WhatsApp Cloud API</strong>
                  <p>En Meta, configura esta URL como callback y pega el token de verificaciÃ³n que generes aquÃ­.</p>
                </div>
              </div>
              <Field label="URL de callback">
                <div className="settings-copy-field">
                  <input className="input" value={integrations.data.meta.callbackUrl} readOnly aria-label="URL de callback de Meta" />
                  <button className="btn btn-sm" type="button" onClick={() => void copyToClipboard(integrations.data!.meta.callbackUrl, 'URL de callback')}>
                    <Copy size={13} /> Copiar
                  </button>
                </div>
              </Field>
              <div className="settings-integration-status">
                <span>Token de verificaciÃ³n</span>
                <Pill color={integrations.data.meta.hasVerifyToken ? 'green' : 'orange'}>
                  {integrations.data.meta.hasVerifyToken ? 'Configurado' : 'Pendiente'}
                </Pill>
              </div>
              {generatedWebhookToken ? (
                <Notice>
                  <strong>Guarda este token ahora; solo se muestra una vez.</strong>
                  <div className="settings-copy-field settings-token-field">
                    <input className="input" value={generatedWebhookToken} readOnly aria-label="Token de verificaciÃ³n generado" />
                    <button className="btn btn-sm" type="button" onClick={() => void copyToClipboard(generatedWebhookToken, 'Token')}>
                      <Copy size={13} /> Copiar
                    </button>
                  </div>
                </Notice>
              ) : null}
              <button
                className="btn btn-primary"
                type="button"
                disabled={rotateWebhookToken.isPending}
                onClick={() => {
                  setGeneratedWebhookToken('');
                  rotateWebhookToken.mutate();
                }}
              >
                <KeyRound size={14} /> {rotateWebhookToken.isPending ? 'Generandoâ€¦' : integrations.data.meta.hasVerifyToken ? 'Rotar mi token' : 'Generar mi token'}
              </button>
              <div className="settings-integration-divider" />
              <div className="settings-integration-status">
                <span>App Secret</span>
                <Pill color={integrations.data.meta.appSecretSource === 'none' ? 'orange' : 'green'}>
                  {integrations.data.meta.appSecretSource === 'workspace' ? 'Del espacio de trabajo' : integrations.data.meta.appSecretSource === 'server' ? 'Del servidor' : 'No configurado'}
                </Pill>
              </div>
              {isWorkspaceAdmin ? (
                <>
                  <Field label="App Secret de Meta" help="Se cifra al guardar y no se puede recuperar desde la interfaz.">
                    <input
                      className="input"
                      type="password"
                      autoComplete="new-password"
                      value={metaAppSecret}
                      onChange={(event) => setMetaAppSecret(event.target.value)}
                      placeholder="Pega el App Secret de tu aplicaciÃ³n"
                    />
                  </Field>
                  <button className="btn" type="button" disabled={!metaAppSecret.trim() || saveMetaSecret.isPending} onClick={() => saveMetaSecret.mutate()}>
                    {saveMetaSecret.isPending ? 'Guardandoâ€¦' : 'Guardar App Secret'}
                  </button>
                </>
              ) : (
                <p className="settings-integration-help">Solo un administrador puede configurar el App Secret del espacio de trabajo.</p>
              )}
            </div>
          ) : integrations.isError ? (
            <Notice>{integrations.error instanceof Error ? integrations.error.message : 'No se pudo cargar la configuraciÃ³n de Meta.'}</Notice>
          ) : <LoadingState label="Cargando configuraciÃ³n de Metaâ€¦" />}
        </Card>

        <Card title="OpenAI" subtitle="Usa una API key propia y elige un modelo GPT disponible" className="settings-card settings-integration-card">
          {integrations.data ? (
            <div className="settings-integration-content">
              <div className="settings-card-intro">
                <span className="settings-icon"><KeyRound size={18} /></span>
                <div>
                  <strong>Inteligencia artificial del espacio</strong>
                  <p>La API key y el modelo se comparten con las herramientas de IA del espacio de trabajo.</p>
                </div>
              </div>
              <div className="settings-integration-status">
                <span>API key</span>
                <Pill color={integrations.data.openAi.hasApiKey ? 'green' : 'orange'}>
                  {integrations.data.openAi.keySource === 'workspace' ? 'Configurada aquÃ­' : integrations.data.openAi.keySource === 'server' ? 'Configurada en servidor' : 'Pendiente'}
                </Pill>
              </div>
              {isWorkspaceAdmin ? (
                <>
                  <Field label="API key de OpenAI" help="Se cifra al guardar. DÃ©jalo vacÃ­o para conservar la clave actual.">
                    <input
                      className="input"
                      type="password"
                      autoComplete="new-password"
                      value={openAiApiKey}
                      onChange={(event) => setOpenAiApiKey(event.target.value)}
                      placeholder={integrations.data.openAi.hasApiKey ? 'API key guardada Â· escribe solo para reemplazarla' : 'sk-â€¦'}
                    />
                  </Field>
                  <div className="settings-integration-status">
                    <span>Modelo actual</span>
                    <Pill>{integrations.data.openAi.model}</Pill>
                  </div>
                  <div className="settings-model-actions">
                    <button className="btn" type="button" disabled={loadOpenAiModels.isPending} onClick={() => loadOpenAiModels.mutate()}>
                      <RefreshCw size={13} /> {loadOpenAiModels.isPending ? 'Consultandoâ€¦' : 'Cargar modelos disponibles'}
                    </button>
                  </div>
                  {availableModels.length ? (
                    <Field label="Modelo GPT">
                      <select className="select" value={openAiModel} onChange={(event) => setOpenAiModel(event.target.value)}>
                        <option value="">Selecciona un modelo</option>
                        {availableModels.map((model) => <option key={model} value={model}>{model}</option>)}
                      </select>
                    </Field>
                  ) : null}
                  <button className="btn btn-primary" type="button" disabled={!openAiModel || saveOpenAi.isPending} onClick={() => saveOpenAi.mutate()}>
                    {saveOpenAi.isPending ? 'Guardandoâ€¦' : 'Guardar configuraciÃ³n de OpenAI'}
                  </button>
                  <div className="settings-integration-help">
                    Se listan modelos de texto compatibles detectados para tu API key. ChatGPT Plus es un plan de ChatGPT, no un modelo de API.
                  </div>
                </>
              ) : (
                <p className="settings-integration-help">Solo un administrador puede cambiar la API key o el modelo de OpenAI del espacio de trabajo.</p>
              )}
            </div>
          ) : integrations.isError ? (
            <Notice>{integrations.error instanceof Error ? integrations.error.message : 'No se pudo cargar la configuraciÃ³n de OpenAI.'}</Notice>
          ) : <LoadingState label="Cargando configuraciÃ³n de OpenAIâ€¦" />}
        </Card>
      </div>
    </>
  );
}

type IntegrationSettings = {
  meta: {
    callbackUrl: string;
    hasVerifyToken: boolean;
    appSecretSource: 'workspace' | 'server' | 'none';
  };
  openAi: {
    hasApiKey: boolean;
    keySource: 'workspace' | 'server' | 'none';
    model: string;
  };
};

/* ------------------------------ FacturaciÃ³n ----------------------------- */

type Billing = {
  subscription: Record<string, any> & { planKey: string; status: string };
  plan: Record<string, any> & { key: string; name: string; limits: Record<string, number | null>; features: string[]; priceAmount: string | null; currency: string } | null;
  availablePlans: Array<{ key: string; name: string; features: string[]; currency: string }>;
  usage: { users: number; contacts: number; campaigns: number; storageBytes: number };
  limits: Record<string, number | null>;
};

export function BillingModule() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const billing = useQuery({ queryKey: ['billing'], queryFn: () => api.get<Billing>('/billing') });
  const usage = useQuery({ queryKey: ['usage'], queryFn: () => api.get<any[]>('/usage') });

  const changePlan = useMutation({
    mutationFn: (planKey: string) => api.patch('/billing/plan', { planKey }),
    onSuccess: () => { notify('Plan actualizado', 'success'); queryClient.invalidateQueries({ queryKey: ['billing'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  const sandboxCheckout = useMutation({
    mutationFn: async (planKey: string) => {
      const intent: any = await api.post('/billing/checkout', { planKey });
      await api.post(`/billing/payments/${intent.id}/confirm`);
      return intent;
    },
    onSuccess: () => { notify('Pago sandbox confirmado y plan activado', 'success'); queryClient.invalidateQueries({ queryKey: ['billing'] }); },
    onError: (error: Error) => notify(error.message, 'error'),
  });

  if (billing.isLoading) return <LoadingState />;
  if (!billing.data) return <Notice>No se pudo cargar la informaciÃ³n de facturaciÃ³n.</Notice>;
  const data = billing.data;

  const usageRows = [
    { key: 'contacts', label: 'Contactos', value: data.usage.contacts, max: data.limits.contacts },
    { key: 'users', label: 'Usuarios', value: data.usage.users, max: data.limits.users },
    { key: 'campaigns', label: 'CampaÃ±as', value: data.usage.campaigns, max: data.limits.campaigns },
    { key: 'storageBytes', label: 'Almacenamiento', value: data.usage.storageBytes, max: data.limits.storageBytes },
  ];

  return (
    <>
      <PageHeading eyebrow="Plan y recursos" title="SuscripciÃ³n y facturaciÃ³n" description="Plan contratado, lÃ­mites reales y consumo actual de tu espacio de trabajo." />
      <div className="grid-2">
        <Card title="Plan actual" subtitle={`SuscripciÃ³n: ${data.subscription.status}`} action={<CreditCard size={16} style={{ color: '#8b5cf6' }} />}>
          {data.plan ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <h2 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>{data.plan.name}</h2>
                <strong style={{ fontSize: 16 }}>{data.plan.priceAmount ? formatMoney(data.plan.priceAmount, data.plan.currency) : 'â€”'}</strong>
              </div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 12 }}>
                {(data.plan.features ?? []).map((feature: string) => <Pill key={feature} color="violet">{feature}</Pill>)}
              </div>
            </>
          ) : <EmptyState title="Sin plan asignado" description="Selecciona un plan para activar tu suscripciÃ³n." />}
        </Card>

        <Card title="Uso del espacio de trabajo" subtitle="Valores reales consultados en la base de datos">
          {usageRows.map((row) => (
            <div key={row.key} style={{ marginBottom: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 5 }}>
                <span>{row.label}</span>
                <span style={{ color: 'var(--muted)' }}>
                  {row.key === 'storageBytes' ? bytes(row.value) : formatNumber(row.value)} / {row.max == null ? 'ilimitado' : row.key === 'storageBytes' ? bytes(row.max) : formatNumber(row.max)}
                </span>
              </div>
              <Bar value={row.value} max={row.max == null ? row.value || 1 : row.max} />
            </div>
          ))}
        </Card>
      </div>

      <Card title="Cambiar de plan" subtitle="El cambio se aplica de inmediato en tu suscripciÃ³n">
        <div className="grid-3">
          {data.availablePlans.map((plan) => (
            <div key={plan.key} className="glass-subtle" style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>{plan.name}</strong>
                {data.subscription.planKey === plan.key ? <Pill color="green">Actual</Pill> : null}
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '10px 0' }}>
                {plan.features.map((feature: string) => <span key={feature} className="badge-soft" style={{ fontSize: 9 }}>{feature}</span>)}
              </div>
              <button
                className="btn btn-sm"
                type="button"
                disabled={data.subscription.planKey === plan.key || changePlan.isPending}
                onClick={() => { if (window.confirm(`Â¿Cambiar al plan ${plan.name}?`)) changePlan.mutate(plan.key); }}
              >
                {data.subscription.planKey === plan.key ? <><Check size={12} /> Plan actual</> : 'Seleccionar plan'}
              </button>
              {data.subscription.planKey !== plan.key ? (
                <button
                  className="btn btn-sm"
                  type="button"
                  style={{ marginTop: 6 }}
                  disabled={sandboxCheckout.isPending}
                  onClick={() => { if (window.confirm(`Â¿Simular pago sandbox para ${plan.name}?`)) sandboxCheckout.mutate(plan.key); }}
                >
                  {sandboxCheckout.isPending ? 'Procesandoâ€¦' : 'Pagar (sandbox)'}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Historial de uso" subtitle="Registros de consumo por perÃ­odo">
        {usage.isLoading ? <LoadingState /> : usage.isError ? (
          <EmptyState
            title="No se pudo cargar el historial de uso"
            description="Comprueba tu conexiÃ³n e intÃ©ntalo de nuevo."
            action={<button className="btn btn-sm" type="button" onClick={() => usage.refetch()}>Reintentar</button>}
          />
        ) : !usage.data?.length ? (
          <EmptyState title="Sin registros de uso" description="El uso se acumula a medida que se registran mensajes y contactos." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>PerÃ­odo</th><th>MÃ©trica</th><th>Cantidad</th></tr></thead>
              <tbody>
                {usage.data.map((record: any) => (
                  <tr key={record.id}>
                    <td>{formatDate(record.periodStart)}</td>
                    <td>{record.metric ?? 'â€”'}</td>
                    <td>{formatNumber(record.quantity ?? record.value ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Notice>
        <AlertTriangle size={13} /> Los costes reales de Meta (conversaciones y plantillas) dependen del paÃ­s, categorÃ­a y facturaciÃ³n de tu cuenta. Deben consultarse en el panel de facturaciÃ³n de Meta; esta plataforma no los estima ni los inventa.
      </Notice>
    </>
  );
}

