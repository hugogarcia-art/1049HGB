/**
 * Datos de DEMOSTRACIÓN para visualizar la interfaz de SMART REMARKETING.
 *
 * IMPORTANTE: estos datos son ficticios y solo se usan para previsualización
 * y desarrollo de UI. NO representan registros reales de clientes.
 *
 * Para conectar las APIs reales, reemplaza el consumo de estos datos por
 * las llamadas a `api` en cada módulo (src/lib/api.ts).
 */
export const DEMO_MODE = true;

export const demoSummary = {
  contacts: { total: 1284, new: 47, hot: 186, cold: 412, buyers: 94, vip: 31, recovered: 18 },
  campaigns: { active: 3, total: 12 },
  messages: { sent: 8420, delivered: 8102, read: 5210, failed: 318, responseRate: 24 },
  sales: { count: 94, revenue: 28740 },
  periodDays: 30,
};

export const demoContacts = [
  { id: '1', name: 'María Quispe', phoneE164: '+59171234567', classification: 'hot', score: 82, interestLevel: 85, consentStatus: 'opted_in', commercialStage: 'qualified', tags: ['interesado', 'vip'], lastInteractionAt: new Date().toISOString(), createdAt: new Date().toISOString() },
  { id: '2', name: 'Carlos Mamani', phoneE164: '+59172345678', classification: 'cold', score: 34, interestLevel: 28, consentStatus: 'unknown', commercialStage: 'new', tags: ['frio'], lastInteractionAt: null, createdAt: new Date().toISOString() },
  { id: '3', name: 'Lucía Fernández', phoneE164: '+59173456789', classification: 'buyer', score: 95, interestLevel: 90, consentStatus: 'opted_in', commercialStage: 'won', tags: ['comprador'], lastInteractionAt: new Date().toISOString(), createdAt: new Date().toISOString() },
];

export const demoSegments = [
  { id: 's1', name: 'Clientes calientes con consentimiento', description: 'Alta intención de compra', conditions: {}, isDynamic: true },
  { id: 's2', name: 'Clientes fríos 30 días', description: 'Sin interacción reciente', conditions: {}, isDynamic: true },
];

export const demoCampaigns = [
  { id: 'c1', name: 'Recuperación de clientes fríos', status: 'running', type: 'template', templateName: 'recuperacion_clientes', createdAt: new Date().toISOString(), rateLimitPerMinute: 60, scheduledAt: null, stats: { total: 412, sent: 398, delivered: 380, read: 210, failed: 18 } },
  { id: 'c2', name: 'Promoción VIP', status: 'scheduled', type: 'template', templateName: 'promo_vip', createdAt: new Date().toISOString(), rateLimitPerMinute: 60, scheduledAt: new Date().toISOString(), stats: { total: 31, sent: 0, delivered: 0, read: 0, failed: 0 } },
];

export const demoSeries = {
  contacts: [
    { day: '2026-11-01', value: 12 }, { day: '2026-11-02', value: 18 }, { day: '2026-11-03', value: 9 },
    { day: '2026-11-04', value: 24 }, { day: '2026-11-05', value: 31 }, { day: '2026-11-06', value: 22 },
    { day: '2026-11-07', value: 27 },
  ],
  messages: [
    { day: '2026-11-01', sent: 120, delivered: 114 }, { day: '2026-11-02', sent: 180, delivered: 172 },
    { day: '2026-11-03', sent: 95, delivered: 90 }, { day: '2026-11-04', sent: 210, delivered: 201 },
    { day: '2026-11-05', sent: 260, delivered: 248 }, { day: '2026-11-06', sent: 190, delivered: 182 },
    { day: '2026-11-07', sent: 230, delivered: 219 },
  ],
  sales: [
    { day: '2026-11-01', value: '320', count: 2 }, { day: '2026-11-02', value: '480', count: 3 },
    { day: '2026-11-03', value: '210', count: 1 }, { day: '2026-11-04', value: '640', count: 4 },
    { day: '2026-11-05', value: '890', count: 5 }, { day: '2026-11-06', value: '410', count: 2 },
    { day: '2026-11-07', value: '520', count: 3 },
  ],
  campaigns: demoCampaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, total: c.stats.total, sent: c.stats.sent, delivered: c.stats.delivered, read: c.stats.read })),
};

export const demoActivity = {
  newContacts: demoContacts.map((c) => ({ id: c.id, name: c.name, phoneE164: c.phoneE164, createdAt: c.createdAt })),
  campaigns: demoCampaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, createdAt: c.createdAt })),
  sales: [{ id: 'v1', amount: '28740', soldAt: new Date().toISOString(), verifiedSource: 'demo' }],
  errors: [],
};
