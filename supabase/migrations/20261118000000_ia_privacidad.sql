-- Parte 30: privacidad del asistente. El comerciante decide si el asistente puede usar cifras de ventas y pedidos.
-- true = permitido (como hasta ahora). false = el asistente no recibe esas cifras.
alter table public.tenant_settings
  add column if not exists ai_share_sales boolean not null default true;
