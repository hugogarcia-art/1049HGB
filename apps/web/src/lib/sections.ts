import {
  Bot,
  Package,
  Building2,
  ChartNoAxesCombined,
  Contact,
  CreditCard,
  FolderOpen,
  LayoutDashboard,
  Megaphone,
  MessageCircle,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
  UsersRound,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

export type Section = {
  slug: string;
  label: string;
  group: string;
  description: string;
  icon: LucideIcon;
};

/** Catálogo único de módulos. Se importa desde componentes cliente y servidor sin cruzar el límite 'use client'. */
export const SECTIONS: Section[] = [
  { slug: 'dashboard', label: 'Dashboard', group: 'General', description: 'Visión general del negocio con métricas reales', icon: LayoutDashboard },
  { slug: 'contactos', label: 'Contactos', group: 'General', description: 'Captura automática y base de datos de clientes', icon: Contact },
  { slug: 'crm', label: 'CRM', group: 'General', description: 'Seguimiento comercial y fichas detalladas', icon: UsersRound },
  { slug: 'campanas', label: 'Campañas', group: 'Remarketing', description: 'Crea, segmenta y controla campañas', icon: Megaphone },
  { slug: 'remarketing', label: 'Remarketing', group: 'Remarketing', description: 'Audiencias elegibles y recuperación', icon: RotateCcw },
  { slug: 'automatizaciones', label: 'Automatizaciones', group: 'Remarketing', description: 'Reglas de seguimiento automático', icon: Workflow },
  { slug: 'segmentos', label: 'Segmentos', group: 'Remarketing', description: 'Audiencias dinámicas por condiciones', icon: SlidersHorizontal },
  { slug: 'analitica', label: 'Analítica', group: 'Inteligencia', description: 'Rendimiento, conversiones y Series', icon: ChartNoAxesCombined },
  { slug: 'archivos', label: 'Archivos multimedia', group: 'Operaciones', description: 'Imágenes, videos, documentos y PDF', icon: FolderOpen },
  { slug: 'whatsapp', label: 'WhatsApp', group: 'Operaciones', description: 'Cuenta, números, plantillas y calidad', icon: MessageCircle },
  { slug: 'agente-ia', label: 'Agente IA', group: 'Operaciones', description: 'Agente de ventas 24/7 que responde y envía multimedia', icon: Bot },
  { slug: 'productos', label: 'Productos', group: 'Operaciones', description: 'Catálogo con imágenes, videos, PDF y detalles para que la IA venda', icon: Package },
  { slug: 'equipo', label: 'Usuarios y equipo', group: 'Operaciones', description: 'Accesos, roles y permisos', icon: Users },
  { slug: 'configuracion', label: 'Configuración', group: 'Operaciones', description: 'Espacio de trabajo y ajustes', icon: Settings },
  { slug: 'perfil', label: 'Mi perfil', group: 'General', description: 'Portada, foto y datos personales', icon: User },
  { slug: 'facturacion', label: 'Suscripción y facturación', group: 'Operaciones', description: 'Plan, límites y uso de recursos', icon: CreditCard },
  { slug: 'reenads', label: 'ReenAds', group: 'Marketing', description: 'Campañas de anuncios con IA e imagen', icon: Megaphone },
  { slug: 'reenmanager', label: 'ReenManager', group: 'Marketing', description: 'Publicación multi-ubicación en Facebook e Instagram', icon: Megaphone },
  { slug: 'administracion', label: 'Administración SaaS', group: 'Plataforma', description: 'Empresas, suscripciones y uso de recursos', icon: Building2 },
];

export const SECTION_SLUGS = SECTIONS.map((section) => section.slug);

export const BRAND_ICON = Sparkles;
