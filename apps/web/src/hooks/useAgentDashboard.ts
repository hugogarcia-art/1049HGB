"use client";

import { useEffect, useState } from 'react';

interface SaleStat {
  totalPedidos: number;
  ventasConfirmadas: number;
  pedidosPendientes: number;
  qrGenerados: number;
  pagosFallidos: number;
}

interface ActiveConversation {
  id: string;
  phone: string;
  state: string;
  product?: string;
  createdAt: Date;
  lastMessage: string;
}

export function useAgentDashboard() {
  const [stats, setStats] = useState<SaleStat | null>(null);
  const [conversations, setConversations] = useState<ActiveConversation[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        // Obtener estadísticas del panel
        const statsRes = await fetch('/api/agent/dashboard/stats', {
          cache: 'no-store',
        });
        const statsData = await statsRes.json();
        setStats(statsData);

        // Obtener conversaciones activas
        const convRes = await fetch('/api/agent/dashboard/conversations', {
          cache: 'no-store',
        });
        const convData = await convRes.json();
        setConversations(convData || []);

        setLoading(false);
      } catch (error) {
        console.error('Error fetching agent dashboard data:', error);
        setLoading(false);
      }
    }

    fetchData();

    // Actualizar cada 30 segundos
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  return { stats, conversations, loading };
}