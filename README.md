# Carlos Finanzas 2027
Aplicación web instalable (PWA) en español. No requiere servidor de datos, registro de usuario, ni conexión bancaria.

## Publicación en GitHub Pages
1. En https://github.com/new crea un repositorio público, por ejemplo `carlos-finanzas`.
2. Sube **los archivos y la carpeta icons que están dentro de este ZIP** a la raíz del repositorio (no subas el ZIP ni una carpeta que los contenga). Se necesitan index.html, styles.css, app.js, manifest.webmanifest, sw.js, .nojekyll e icons/.
3. En Settings → Pages → Build and deployment, selecciona Deploy from a branch, rama main y carpeta / (root), y guarda. Espera el enlace HTTPS que indique GitHub Pages.
4. Abre ese enlace en Safari de tu iPhone. Usa Compartir → Añadir a pantalla de inicio. Ábrela desde el icono; espera el mensaje de disponibilidad sin conexión en Ajustes y prueba en modo avión.
5. Ve a Ajustes y carga tu configuración privada (archivo JSON separado), o introduce manualmente tus importes, saldos y fechas. **No subas el JSON privado a GitHub.**

## Uso
- Registra ingresos, gastos en efectivo/débito, compras a crédito, pagos de tarjeta y transferencias cuando ocurren.
- Ajustes → Mis tarjetas de crédito: añade cada tarjeta con nombre, deuda de apertura, pago previsto y fin de promoción. Guarda la configuración. Una compra a crédito aumenta la deuda y el gasto; un pago reduce la deuda y el efectivo, sin volver a contar el gasto.
- La versión 2.1 migra automáticamente datos y respaldos de versión 2: conserva la deuda de apertura y los pagos anteriores en «Tarjeta anterior». Renómbrala o redistribuye los saldos de apertura y reasigna pagos históricos si corresponde; no registres nuevamente importes ya incluidos. Las compras antiguas registradas como gasto se mantienen como efectivo hasta que las edites.
- El flujo de efectivo del periodo excluye compras a crédito e incluye pagos. Los gastos por categoría incluyen compras a crédito; el presupuesto muestra los pagos aparte. Las provisiones de efectivo estimadas incluyen consumo pendiente y pagos previstos pendientes.
- En Resumen cambia entre semana (lunes a domingo), mes y año. El remanente del periodo no es un saldo bancario.
- La cifra de dinero libre es el saldo disponible inicial + movimientos registrados hasta hoy, menos las provisiones que faltan del mes actual. No considera ingresos futuros y solo es exacta si registras todos tus movimientos.
- El presupuesto compara gastos registrados con tu plan mensual. El ingreso previsto se calcula con cuatro cheques para evitar contar con cheques adicionales.
- En Movimientos puedes filtrar, editar, borrar y exportar a CSV.
- Configura saldos iniciales de emergencia, deuda, disponible y fondo inmobiliario de manera consistente al comenzar; no registres de nuevo movimientos ya incluidos en ellos.
- En Ajustes exporta un respaldo JSON frecuentemente. Restaurar reemplaza todos los datos del dispositivo. No se sincroniza entre teléfonos o computadoras. Los archivos descargados son privados y no están cifrados.

## Privacidad
El repositorio contiene únicamente código y categorías genéricas. Los registros se guardan en IndexedDB en el navegador/instalación de cada dispositivo. No hay conexiones externas para almacenar movimientos. Un navegador o sistema puede borrar almacenamiento local; conserva copias privadas. No es una aplicación bancaria ni un sistema contable certificado. No tiene bloqueo por PIN propio; protege tu dispositivo.

## Prueba local
Desde la raíz: `python3 -m http.server 8000`, después visita http://localhost:8000. No abras index.html mediante file:// para probar el service worker.
