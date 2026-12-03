// Asistente de IA: planes, topes y reglas. Todo se ajusta aquí.
// El plan vive en tenants.ai_plan ('off' por defecto): es un complemento aparte del plan de la tienda.
export const AI_PLANS = {
  off: { label: 'Sin asistente', customer: 0, merchant: 0 },
  basic: { label: 'Asistente básico', customer: 1500, merchant: 300 }, // mensajes por mes
  pro: { label: 'Asistente pro', customer: 6000, merchant: 1500 },
} as const;
export type AiPlan = keyof typeof AI_PLANS;
export type Audience = 'customer' | 'merchant';
export const planOf = (v: unknown): AiPlan => (typeof v === 'string' && v in AI_PLANS ? (v as AiPlan) : 'off');
export const aiOn = (plan: unknown): boolean => planOf(plan) !== 'off';

export const LIMITS = {
  maxInputChars: 600, // largo de lo que escribe la persona
  maxHistory: 10, // mensajes anteriores que se reenvían al modelo
  maxToolSteps: 5, // vueltas máximas modelo → herramienta → modelo
  customerPerMinute: 6, // por visitante
  tenantPerMinute: 40, // por tienda (protege contra spam con muchos visitantes falsos)
  conversationsPerIpHour: 8, // conversaciones nuevas por IP y tienda
  maxRows: 25, // filas que una herramienta le entrega al modelo
  maxProducts: 8, // productos por búsqueda
} as const;

export const MODEL = 'gemini-3.5-flash-lite'; // económico; se cambia con la variable AI_MODEL
