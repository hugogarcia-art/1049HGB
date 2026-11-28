'use client';

import { useEffect, useState } from 'react';
import { UserPlus, Zap } from 'lucide-react';
import { clientApi, errorMessage } from '@/lib/api';
import { Badge, GlassCard, Modal, PageHeader } from '@/components/ui';

const EMPTY_USER = { email: '', fullName: '', password: '', role: 'agent' };
const EMPTY_FLOW = { name: '', inactiveDays: 3, action: 'update_classification', value: 'cold' };

export default function SettingsPage() {
  const [team, setTeam] = useState<any[]>([]);
  const [automations, setAutomations] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [modal, setModal] = useState<'user' | 'automation' | null>(null);
  const [user, setUser] = useState(EMPTY_USER);
  const [flow, setFlow] = useState(EMPTY_FLOW);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    try {
      const [u, a, t] = await Promise.all([
        clientApi<any[]>('/team'),
        clientApi<any[]>('/automations'),
        clientApi<any[]>('/tasks'),
      ]);
      setTeam(u); setAutomations(a); setTasks(t);
    } catch (err) { setError(errorMessage(err)); }
  }

  useEffect(() => { load(); }, []);

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await clientApi('/users', { method: 'POST', body: JSON.stringify(user) });
      setModal(null); setUser(EMPTY_USER); setNotice('Usuario invitado correctamente.'); await load();
    } catch (err) { setError(errorMessage(err)); }
  }

  async function createAutomation(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await clientApi('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: flow.name,
          trigger: { type: 'no_reply', inactiveDays: Number(flow.inactiveDays) },
          conditions: {},
          actions: [{ type: flow.action, value: flow.value }],
        }),
      });
      setModal(null); setFlow(EMPTY_FLOW); setNotice('Automatización creada.'); await load();
    } catch (err) { setError(errorMessage(err)); }
  }

  async function runAutomations() {
    try {
      const result = await clientApi<any>('/automations/run', { method: 'POST' });
      setNotice(`Automatizaciones ejecutadas: ${result.executed} contactos procesados.`);
      await load();
    } catch (err) { setError(errorMessage(err)); }
  }

  return (
    <>
      <PageHeader
        title="Configuración"
        subtitle="Equipo, automatizaciones y tareas del espacio de trabajo."
        actions={
          <>
            <button className="btn" onClick={() => setModal('automation')}><Zap size={14} /> Nueva automatización</button>
            <button className="btn btn-primary" onClick={() => setModal('user')}><UserPlus size={15} /> Invitar usuario</button>
          </>
        }
      />
      {error ? <div className="glass mb-4 border-red-400/30 p-4 text-xs text-red-300">{error}</div> : null}
      {notice ? <div className="glass mb-4 border-emerald-400/30 p-4 text-xs text-emerald-300">{notice}</div> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <GlassCard className="p-5">
          <h2 className="mb-3 text-sm font-bold">Equipo</h2>
          <div className="space-y-2">
            {team.map((member) => (
              <div key={member.id} className="glass-subtle flex items-center justify-between p-3">
                <div><p className="text-xs font-semibold">{member.fullName || member.email}</p><p className="text-muted text-[10px]">{member.email}</p></div>
                <Badge className="badge-blue">{member.role}</Badge>
              </div>
            ))}
            {!team.length ? <p className="text-muted py-6 text-center text-xs">Solo hay un miembro en este espacio.</p> : null}
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-bold">Automatizaciones</h2><button className="btn btn-sm" onClick={runAutomations}>Ejecutar</button></div>
          <div className="space-y-2">
            {automations.map((flow) => (
              <div key={flow.id} className="glass-subtle p-3">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold">{flow.name}</p><Badge className={flow.enabled ? 'badge-green' : ''}>{flow.enabled ? 'Activa' : 'Pausada'}</Badge></div>
                <p className="text-muted mt-1 text-[10px]">{JSON.stringify(flow.trigger)}</p>
              </div>
            ))}
            {!automations.length ? <p className="text-muted py-6 text-center text-xs">Sin flujos configurados.</p> : null}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="mt-5 p-5">
        <h2 className="mb-3 text-sm font-bold">Tareas generadas</h2>
        <div className="space-y-2">
          {tasks.slice(0, 10).map((task) => (
            <div key={task.id} className="glass-subtle flex items-center justify-between p-3">
              <p className="text-xs font-semibold">{task.title}</p>
              <Badge className="badge-orange">{task.status}</Badge>
            </div>
          ))}
          {!tasks.length ? <p className="text-muted py-6 text-center text-xs">No hay tareas pendientes.</p> : null}
        </div>
      </GlassCard>

      <Modal open={modal === 'user'} onClose={() => setModal(null)} title="Invitar usuario">
        <form className="space-y-4" onSubmit={invite}>
          <div><label className="label">Nombre</label><input className="input" value={user.fullName} onChange={(e) => setUser({ ...user, fullName: e.target.value })} required /></div>
          <div><label className="label">Correo</label><input className="input" type="email" value={user.email} onChange={(e) => setUser({ ...user, email: e.target.value })} required /></div>
          <div><label className="label">Contraseña temporal</label><input className="input" type="password" value={user.password} onChange={(e) => setUser({ ...user, password: e.target.value })} required /></div>
          <div>
            <label className="label">Rol</label>
            <select className="select" value={user.role} onChange={(e) => setUser({ ...user, role: e.target.value })}>
              <option value="admin">Admin</option><option value="supervisor">Supervisor</option><option value="agent">Agente</option>
            </select>
          </div>
          <button className="btn btn-primary w-full" type="submit">Invitar</button>
        </form>
      </Modal>

      <Modal open={modal === 'automation'} onClose={() => setModal(null)} title="Nueva automatización">
        <form className="space-y-4" onSubmit={createAutomation}>
          <div><label className="label">Nombre</label><input className="input" value={flow.name} onChange={(e) => setFlow({ ...flow, name: e.target.value })} required /></div>
          <div><label className="label">Días sin respuesta</label><input className="input" type="number" min={1} value={flow.inactiveDays} onChange={(e) => setFlow({ ...flow, inactiveDays: Number(e.target.value) })} /></div>
          <div>
            <label className="label">Acción</label>
            <select className="select" value={flow.action} onChange={(e) => setFlow({ ...flow, action: e.target.value })}>
              <option value="update_classification">Clasificar como frío</option>
              <option value="create_task">Crear tarea</option>
            </select>
          </div>
          <div><label className="label">Valor</label><input className="input" value={flow.value} onChange={(e) => setFlow({ ...flow, value: e.target.value })} /></div>
          <button className="btn btn-primary w-full" type="submit">Crear flujo</button>
        </form>
      </Modal>
    </>
  );
}
