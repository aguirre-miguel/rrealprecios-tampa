-- PROPUESTA. No ejecutar sin coordinar las automatizaciones REST.
-- Objetivo: que la fila tampa deje de poder escribirse solo con la llave anónima.
-- Las automatizaciones deben pasar a service_role (servidor) o a un usuario técnico.

alter table public.app_state enable row level security;

-- Lectura autenticada de la fila Tampa.
create policy app_state_tampa_select_auth
  on public.app_state
  for select
  to authenticated
  using (id = 'tampa');

-- Escritura autenticada de la fila Tampa.
create policy app_state_tampa_write_auth
  on public.app_state
  for insert
  to authenticated
  with check (id = 'tampa');

create policy app_state_tampa_update_auth
  on public.app_state
  for update
  to authenticated
  using (id = 'tampa')
  with check (id = 'tampa');

-- La llave de servicio (solo en servidor / automatizaciones) sigue saltándose RLS.
-- No poner service_role en index.html ni en GitHub Pages.
