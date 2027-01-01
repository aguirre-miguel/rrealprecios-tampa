# Tablas compartidas de PreciosPro

Tampa usa el mismo proyecto de Supabase que Atlanta.

Las tablas `app_snapshots` y `price_history_events` se crean con el SQL de Atlanta:

https://github.com/aguirre-miguel/-rrealprecios/blob/main/supabase/round2_backup_tables.sql

Ese archivo es el de las tablas de respaldo. El script de Auth no crea estas tablas y no debe usarse para este paso.

Atlanta dejará RLS activo en esas tablas, con la llave anon limitada a `INSERT`. Tampa solo inserta filas con `market = tampa`.

No copies ese SQL aquí: un segundo `CREATE` distinto puede chocar con el de Atlanta. Si las tablas todavía no existen, la app de Tampa sigue guardando el historial dentro de la fila `app_state` (`id=tampa`) y deja el respaldo del día en el navegador.

Cuando las tablas existan, Tampa escribe:
- `app_snapshots` con `market = tampa`
- `price_history_events` con `market = tampa`

Eso no cambia las columnas de `app_state`.

Para bajar menos datos, Tampa primero lee solo `updated_at` y descarga `data` únicamente si la fila cambió. Las escrituras usan `Prefer: return=minimal`. El sondeo se detiene con la pestaña oculta y, visible, no baja la fila completa más de una vez cada 5 minutos. El contador de bytes descargados del día está en Configuración.
