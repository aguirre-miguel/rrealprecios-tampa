# Tablas compartidas de PreciosPro

Tampa usa el mismo proyecto de Supabase que Atlanta.

Las tablas `app_snapshots` y `price_history_events` se crean con el SQL de Atlanta:

https://github.com/aguirre-miguel/-rrealprecios/blob/main/supabase/migration_preciospro.sql

No copies ese SQL aquí: un segundo `CREATE` distinto puede chocar con el de Atlanta. Si las tablas todavía no existen, la app de Tampa sigue guardando el historial dentro de la fila `app_state` (`id=tampa`) y deja el respaldo del día en el navegador.

Cuando las tablas existan, Tampa escribe:
- `app_snapshots` con `market = tampa`
- `price_history_events` con `market = tampa`

Eso no cambia las columnas de `app_state`.
