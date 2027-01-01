# PreciosPro Tampa — migración T27

La ronda 2 agrega reglas de pedido, empaque por proveedor y el respaldo en las tablas compartidas. Ver `docs/SUPABASE.md`. Las llaves nuevas dentro de `data` son opcionales.

# PreciosPro Tampa — migración T26

Esta versión cambia cómo se guarda en la nube y cómo se protege la app. La fila de Supabase sigue siendo `app_state` con `id = tampa`. El objeto `data` sigue siendo un mapa de llave → texto JSON.

## Qué hay que hacer al publicar

1. Publicar `index.html` en GitHub Pages como siempre.
2. En cada dispositivo, abrir la app y crear una contraseña nueva (mínimo 6 caracteres). Ya no existe una clave escrita en la página.
3. Dejar que la primera sincronización termine. La app baja la nube, mezcla por producto y solo escribe si `updated_at` no cambió.
4. Si un dispositivo tenía datos viejos, no debe “ganar” encima de la nube: la mezcla conserva lo que ya estaba en el servidor cuando no hay una edición más nueva.

## Contraseña

- Se guarda un hash (`tampa_precios_pw_hash_v1`), no el texto.
- Esa llave sí entra en la sincronización, para que el cambio llegue a los demás dispositivos.
- El candado sigue siendo de la pantalla. Quien tenga la llave de Supabase todavía puede leer o escribir la fila por REST, igual que hoy.
- No se activó RLS en este cambio: hacerlo ahora cortaría las automatizaciones que escriben con la llave actual.

### Camino más seguro (propuesto, no aplicado)

El archivo `docs/supabase-rls.sql` deja lista una política para cuando se pueda coordinar el corte:

- La app pasaría a iniciar sesión con Supabase Auth.
- Las automatizaciones REST seguirían funcionando con una llave de servicio guardada fuera del HTML, o con un usuario técnico.
- Hasta entonces, las automatizaciones no cambian: misma tabla, misma fila `tampa`, mismo REST.

## Historial, respaldo y alerta

- El historial de precios ya no se corta a 24 ni a 6 entradas.
- Una vez al día (hora del Este) se guarda un respaldo en el navegador. En Configuración está **Descargar respaldo del día**.
- Si el número de productos activos baja 5 o más, o un 3%, aparece un aviso. No se restaura nada solo.

## Limpieza

Configuración → **Reporte de limpieza** lista:

- activos sin actualizar en 30 días o más
- activos sin precio
- inactivos con el mismo nombre que un activo
- alias que apuntan a un producto inactivo o inexistente

El reporte no borra nada. Se puede bajar en CSV.

## Impacto en automatizaciones REST

Sigue igual:

- `GET /rest/v1/app_state?id=eq.tampa`
- `PATCH` o upsert de la fila `tampa` con `{ data, updated_at }`

Recomendado para no pisar cambios de la app:

1. Leer `data` y `updated_at`.
2. Cambiar solo las llaves necesarias dentro de `data`. Conservar el resto, incluidas llaves nuevas como `tampa_precios_pw_hash_v1` y `tampa_precios_guard_v1`.
3. Escribir con `PATCH ...&updated_at=eq.<el valor leído>`.
4. Si la respuesta viene vacía, volver a leer y mezclar. No reintentar un upsert ciego.

La app de Tampa ya no hace upsert incondicional. Si el chequeo de `updated_at` falla, reintenta la mezcla y, si sigue el choque, no escribe.

## Pruebas

```
sh test/run_safe_sync_test.sh
```

Cubren mezcla entre dos dispositivos, copia vieja, choque de `updated_at`, historial de más de 24 entradas, fallo de PATCH sin pisar la nube, y llaves extra de automatizaciones.
