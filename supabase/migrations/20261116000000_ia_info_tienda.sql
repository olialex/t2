-- Parte 26: información que el comerciante quiere que el asistente use (envíos, pagos, horarios, políticas).
-- Es texto libre y público (los clientes lo ven a través del asistente). Máximo 1500 caracteres.
alter table public.tenant_settings
  add column if not exists ai_info text
  check (ai_info is null or char_length(ai_info) <= 1500);
