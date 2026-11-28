'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Send, ShieldCheck, PlugZap } from 'lucide-react';
import { clientApi, errorMessage } from '@/lib/api';
import { Badge, GlassCard, Modal, PageHeader } from '@/components/ui';

interface Status {
  connected: boolean;
  accounts: any[];
  phones: any[];
  config: { appIdConfigured: boolean; appSecretConfigured: boolean; verifyTokenConfigured: boolean };
}

const EMPTY = { code: '', wabaId: '', phoneNumberId: '', displayName: '' };

export default function WhatsAppPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [connectOpen, setConnectOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [test, setTest] = useState({ phoneNumberId: '', to: '', message: '' });

  async function load() {
    setError('');
    try {
      const st = await clientApi<Status>('/whatsapp/status');
      setStatus(st);
      setTest((prev) => ({ ...prev, phoneNumberId: st.phones[0]?.phoneNumberId ?? '' }));
      if (st.connected) {
        try { setTemplates(await clientApi<any[]>('/whatsapp/templates')); } catch { setTemplates([]); }
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  useEffect(() => { load(); }, []);

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await clientApi('/whatsapp/connect', { method: 'POST', body: JSON.stringify(form) });
      setConnectOpen(false);
      setForm(EMPTY);
      setNotice('Cuenta conectada. Suscribe el webhook desde la app de Meta para recibir mensajes.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function refresh(phoneNumberId: string) {
    try {
      await clientApi(`/whatsapp/phones/${encodeURIComponent(phoneNumberId)}/refresh`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function sendTest(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const result = await clientApi<any>('/whatsapp/test-send', { method: 'POST', body: JSON.stringify(test) });
      setNotice(`Mensaje enviado. WAMID: ${result.providerMessageId ?? '—'}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="WhatsApp Business"
        subtitle="Conexión oficial mediante WhatsApp Business Cloud API. Sin WhatsApp Web ni métodos no oficiales."
        actions={<button className="btn btn-primary" onClick={() => setConnectOpen(true)}><PlugZap size={15} /> Conectar cuenta</button>}
      />

      {error ? <div className="glass mb-4 border-red-400/30 p-4 text-xs text-red-300">{error}</div> : null}
      {notice ? <div className="glass mb-4 border-emerald-400/30 p-4 text-xs text-emerald-300">{notice}</div> : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <GlassCard className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold">Estado de la conexión</h2>
            <Badge className={status?.connected ? 'badge-green' : 'badge-orange'}>{status?.connected ? 'Conectado' : 'Sin conectar'}</Badge>
          </div>
          <div className="space-y-3">
            {(status?.phones ?? []).map((phone) => (
              <div key={phone.id} className="glass-subtle flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-semibold">{phone.displayName || phone.e164 || phone.phoneNumberId}</p>
                  <p className="text-muted mt-1 text-[10px]">{phone.phoneNumberId} · {phone.status ?? 'estado desconocido'}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <Badge className="badge-blue">Límite: {phone.messagingLimit ?? '—'}</Badge>
                    <Badge className="badge-violet">Rendimiento: {phone.throughput ?? '—'}</Badge>
                    <Badge className={phone.webhookSubscribed ? 'badge-green' : 'badge-orange'}>Webhook: {phone.webhookSubscribed ? 'activo' : 'pendiente'}</Badge>
                  </div>
                </div>
                <button className="btn btn-sm" onClick={() => refresh(phone.phoneNumberId)}><RefreshCw size={13} /> Actualizar</button>
              </div>
            ))}
            {!status?.phones.length ? <p className="text-muted py-8 text-center text-xs">No hay números vinculados todavía.</p> : null}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="mb-3 flex items-center gap-2"><ShieldCheck size={16} className="text-emerald-300" /><h2 className="text-sm font-bold">Configuración del servidor</h2></div>
          <div className="space-y-2 text-[11px]">
            <div className="flex items-center justify-between"><span className="text-muted">META_APP_ID</span>{status?.config.appIdConfigured ? <CheckCircle2 size={14} className="text-emerald-400" /> : <span className="text-amber-400">Falta</span>}</div>
            <div className="flex items-center justify-between"><span className="text-muted">META_APP_SECRET</span>{status?.config.appSecretConfigured ? <CheckCircle2 size={14} className="text-emerald-400" /> : <span className="text-amber-400">Falta</span>}</div>
            <div className="flex items-center justify-between"><span className="text-muted">WEBHOOK_VERIFY_TOKEN</span>{status?.config.verifyTokenConfigured ? <CheckCircle2 size={14} className="text-emerald-400" /> : <span className="text-amber-400">Falta</span>}</div>
          </div>
          <p className="text-muted mt-4 text-[10px] leading-relaxed">Los tokens se cifran AES-256-GCM en la base de datos. Nunca se envían al navegador.</p>
        </GlassCard>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <GlassCard className="p-5">
          <h2 className="mb-3 text-sm font-bold">Prueba de envío real</h2>
          <form className="space-y-3" onSubmit={sendTest}>
            <div>
              <label className="label">Phone Number ID</label>
              <input className="input" value={test.phoneNumberId} onChange={(e) => setTest({ ...test, phoneNumberId: e.target.value })} required />
            </div>
            <div>
              <label className="label">Destinatario (E.164)</label>
              <input className="input" placeholder="+59170000000" value={test.to} onChange={(e) => setTest({ ...test, to: e.target.value })} required />
            </div>
            <div>
              <label className="label">Mensaje</label>
              <input className="input" value={test.message} onChange={(e) => setTest({ ...test, message: e.target.value })} required />
            </div>
            <button className="btn btn-primary" type="submit"><Send size={14} /> Enviar prueba</button>
          </form>
        </GlassCard>

        <GlassCard className="p-5">
          <h2 className="mb-3 text-sm font-bold">Plantillas de Meta</h2>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {templates.map((template) => (
              <div key={template.id} className="glass-subtle p-3">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold">{template.name}</p><Badge className={template.status === 'APPROVED' ? 'badge-green' : 'badge-orange'}>{template.status}</Badge></div>
                <p className="text-muted mt-1 text-[10px]">{template.category} · {template.language}</p>
              </div>
            ))}
            {!templates.length ? <p className="text-muted py-8 text-center text-xs">Conecta una cuenta para cargar las plantillas aprobadas.</p> : null}
          </div>
        </GlassCard>
      </div>

      <Modal open={connectOpen} onClose={() => setConnectOpen(false)} title="Conectar Embedded Signup v4">
        <form className="space-y-4" onSubmit={connect}>
          <p className="text-muted text-[11px] leading-relaxed">El código debe venir del flujo oficial de Embedded Signup de Meta con los permisos <strong>whatsapp_business_management</strong> y <strong>whatsapp_business_messaging</strong>.</p>
          <div><label className="label">Código de autorización</label><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></div>
          <div><label className="label">WABA ID</label><input className="input" value={form.wabaId} onChange={(e) => setForm({ ...form, wabaId: e.target.value })} required /></div>
          <div><label className="label">Phone Number ID</label><input className="input" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} required /></div>
          <div><label className="label">Nombre visible</label><input className="input" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></div>
          <button className="btn btn-primary w-full" type="submit">Conectar cuenta oficial</button>
        </form>
      </Modal>
    </>
  );
}
