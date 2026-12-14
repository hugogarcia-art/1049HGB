'use client';

import Image from 'next/image';
import { useAgentDashboard } from '@/hooks/useAgentDashboard';

export default function AgentDashboardPage() {
  const { stats, conversations, loading } = useAgentDashboard();

  if (loading) {
    return (
      <section className="min-h-screen bg-gray-50 py-6">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex justify-center py-12">
            <span className="text-spin text-primary text-3xl">Cargando panel...</span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-screen bg-gray-50 py-6">
      <div className="max-w-7xl mx-auto px-4">
        <header className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight">Panel de Control del Agente</h1>
          <p className="text-muted-foreground text-lg">
            Visor y gestión de ventas 24/7 del agente IA
          </p>
        </header>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl border bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center space-x-3">
              <div className="h-5 w-5 text-primary flex items-center justify-center rounded bg-primary/10">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-primary" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5z"/></svg>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Pedidos Totales</p>
                <p className="text-2xl font-bold">
                  {stats?.totalPedidos ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center space-x-3">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 text-green-600"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M13 2L3 14h9l-1 8 10-12h-9l9-9z" />
                <line x1="3" y1="2" x2="3.01" y2="2" />
                <line x1="21" y1="2" x2="21.01" y2="2" />
              </svg>
              <div>
                <p className="text-sm text-muted-foreground">Ventas Confirmadas</p>
                <p className="text-2xl font-bold">
                  {stats?.ventasConfirmadas ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center space-x-3">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 text-yellow-600"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 1-1.82-.33 1.65 1.65 0 0 1-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 1-.33-1.82 1.65 1.65 0 0 0 .33-1.82l.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 1 1.82.33z" />
              </svg>
              <div>
                <p className="text-sm text-muted-foreground">Pedidos Pendientes</p>
                <p className="text-2xl font-bold">
                  {stats?.pedidosPendientes ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center space-x-3">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 text-blue-600"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M17 21v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21Ha-2 2 0 0 1-2-2h-6l-2-6H3" />
              </svg>
              <div>
                <p className="text-sm text-muted-foreground">QR Generados</p>
                <p className="text-2xl font-bold">
                  {stats?.qrGenerados ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center space-x-3">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 text-red-600"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="10" x2="6" y2="4" />
              </svg>
              <div>
                <p className="text-sm text-muted-foreground">Pagos Fallidos</p>
                <p className="text-2xl font-bold">
                  {stats?.pagosFallidos ?? 0}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="font-semibold mb-4">Conversaciones Activas</h2>
          {conversations.length === 0 ? (
            <p className="text-muted-foreground">No hay conversaciones activas</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {conversations.map((conv) => (
                <div key={conv.id} className="p-3 rounded border-gray-200">
                  <div className="flex items-center space-x-3 mb-2">
                    <span className="text-sm text-foreground">
                      {conv.phone?.slice(-10) || '---'}...
                    </span>
                    <span className={[
  'text-foreground',
  conv.state === 'qr_generated' && 'text-yellow-600',
  conv.state === 'sale_completed' && 'text-green-600',
].filter(Boolean).join(' ')}>
                      {conv.state}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {conv.lastMessage || 'Sin mensajes recientes'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}