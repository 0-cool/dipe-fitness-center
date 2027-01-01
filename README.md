# DIPE Fitness Center

La web pública del gimnasio y su área administrativa, en un solo proyecto.

- **La web**, en `/`: una película de nueve escenas sobre una barra que se va
  cargando. Se recorre con el scroll y termina con 405 libras y nadie debajo:
  *Solo faltas tú.*
- **La administración**, en `/admin`: clientes, mensualidades, pagos por día,
  entradas, ventas de bebidas y ropa, caja, vencimientos y avisos por WhatsApp.
  Ninguna página enlaza con ella: se entra escribiendo la dirección.

Hecho con Next.js, TypeScript, three.js y PostgreSQL. Cómo está organizado y por
qué: [docs/architecture.md](docs/architecture.md).

## Probarlo en tu computadora

```bash
npm install
npm run dev        # http://localhost:3000  y  http://localhost:3000/admin
```

Hace falta Node 22.12 o más nuevo. No hay que instalar ninguna base de datos: en
tu computadora la administración guarda todo en la carpeta `.data`.

La primera vez, `/admin` te pide crear la cuenta del dueño. Si prefieres ver el
panel ya lleno, con 50 clientes inventados:

```bash
npm run demo       # con "npm run dev" detenido; te da el usuario y la contraseña
```

Para empezar de cero, borra la carpeta `.data`.

## Publicar en Netlify

1. **Crea una base de datos PostgreSQL** y copia su dirección de conexión. En Neon
   es la que dice *Pooled connection*; en Supabase, la del *Transaction pooler*.
2. **En Netlify**, en Project configuration > Environment variables, crea:

   | Variable | Valor |
   | --- | --- |
   | `DATABASE_URL` | la dirección de la base de datos, con su contraseña |
   | `ADMIN_SETUP_CODE` | un código largo que inventes tú; se pide una sola vez |

3. **Publica el sitio.** `netlify.toml` ya dice cómo: primero crea o actualiza las
   tablas y después construye la web.
4. **Entra a `/admin`**, escribe el código y crea la cuenta del dueño. Desde ese
   momento la página de instalación deja de existir.
5. Revisa los precios, sube el Excel del gimnasio y añade a tu equipo. La primera
   pantalla te lleva por esos tres pasos.

Si falta algo, `/admin` lo explica en pantalla. La web pública funciona siempre,
con base de datos o sin ella.

### Qué base de datos elegir

Sirve cualquier PostgreSQL. El gimnasio abre unas 300 horas al mes, y eso decide
qué plan gratuito aguanta (límites consultados en diciembre de 2026):

| | Plan gratuito | Para este gimnasio |
| --- | --- | --- |
| **Neon** | 100 horas de cómputo al mes; en su tamaño más pequeño, 400 horas encendida. 1 GB | Alcanza |
| **Supabase** | Sin límite de horas. 500 MB. Se pausa tras una semana sin uso y no hace copias de seguridad | Alcanza, pero hay que guardar copias a mano |
| **Netlify Database** | 48 horas al mes; al pasarlas deja de responder | No alcanza en el plan gratuito |

Con Netlify Database no se define `DATABASE_URL`: Netlify pone la suya y aplica
los cambios de `netlify/database/migrations` por su cuenta.

## Los precios

Vienen puestos y se cambian en `/admin/planes`, sin tocar código. Tres de ellos
salen también en la web, que se actualiza sola al guardar:

| Plan | Precio | En la web se llama |
| --- | --- | --- |
| Inscripción y primer mes | RD$1,100 | Inscripción |
| Mensualidad | RD$950 | Mensualidad |
| Pase por día | RD$100 | Pago por día |

Si hay varios del mismo tipo, la web muestra el primero que se creó: añadir una
oferta no cambia el precio de la portada. Un plan que deja de venderse desaparece
de ella. En `/admin/planes` se ve cuáles son públicos.

Mientras no haya base de datos, o si no responde, la web muestra los importes
escritos en `src/content/gym.ts`.

## Vender bebidas, ropa y otros

En `/admin/ventas` hay dos formas de vender, y se pueden juntar en una misma venta:

- **Productos**, para lo que siempre cuesta lo mismo, como el agua. El dueño los
  crea una vez, con su nombre y su precio, y se venden con un toque. Dos toques
  son dos aguas.
- **Ropa y otros**, para lo que cambia de precio. Se escribe qué es y cuánto
  cuesta en ese momento, por ejemplo «Licra deportiva roja» y 410. No queda como
  producto.

La venta se cierra al decir cómo se paga: efectivo, transferencia, tarjeta o a la
cuenta de un cliente. En este último caso sale de su fondo, o queda debiendo, y no
entra en la caja hasta que pague. «Anotar consumo», en la ficha del cliente, hace
lo mismo.

No se lleva inventario. «Ver el mes» dice cuánto se vendió de cada artículo y se
descarga para Excel. Cambiar el precio de un producto no toca lo ya vendido.

## Traer el Excel del gimnasio

En `/admin/clientes/importar` se sube el mismo archivo que el gimnasio ya usa, sin
prepararlo. El sistema entiende sus columnas y muestra cómo queda todo antes de
guardar nada.

| En el Excel | En el sistema |
| --- | --- |
| `NO.` | El número de cliente. Se conserva |
| `TELÉFONO`, en la columna que quieras | Su teléfono, escrito de cualquier forma |
| `TANDA`, AM o PM | Mañana o tarde |
| `M / D`: M o XDIARIO | Paga por mes o por día |
| `FECHA DE PAGO` | El día en que vence |
| «PONER FECHA CUANDO ASISTA» | Una mensualidad pagada, esperando en su fondo |
| `REFERENCIA`, un número | Dinero en su fondo; si es negativo, lo que debe; del 1 al 9, días pagados |
| `REFERENCIA`, un texto | Una nota del cliente |
| Un 1 en la columna de un día | Una entrada ese día |

Las filas sin nombre o repetidas no entran, y las que parecen un error se señalan.
Mientras nadie haya usado a esos clientes, la importación entera se puede deshacer.

Se puede volver a subir cuando se quiera, por ejemplo después de añadir teléfonos.
Entra quien falte y se completan los teléfonos vacíos. A quien ya estaba no se le
cambia nada más: desde la primera importación, los pagos y las entradas se llevan
aquí y no en el Excel.

El camino de vuelta también existe: en Asistencia, «Ver el mes completo» se
descarga con las mismas columnas.

`tests/support/lista.xlsx` es un archivo pequeño con esa forma y gente inventada,
por si quieres probar sin datos reales.

## Quién puede hacer qué

| | Recepción | Dueño |
| --- | --- | --- |
| Marcar entradas, registrar y editar clientes | Sí | Sí |
| Cobrar el día, vender, renovar, recibir dinero y anotar consumos | Sí | Sí |
| Vender bebidas, ropa y otros | Sí | Sí |
| Deshacer un día o una venta que se acaba de cobrar | 15 minutos, si lo hizo esa persona | Lo mismo, y después puede anularlo |
| Avisar por WhatsApp | Sí | Sí |
| Ver la caja y las ventas | Solo las de hoy | Cualquier día y mes |
| Cambiar precios, fechas de vencimiento y anular | No | Sí, con motivo |
| Planes, productos, mensajes, personal, importar y descargar listas | No | Sí |

Los pagos y las ventas nunca se borran ni se modifican. Se anulan, y queda escrito
quién, cuándo y por qué.

## Órdenes útiles

| Orden | Para qué |
| --- | --- |
| `npm test` | Comprueba las reglas: fechas, dinero, permisos, navegación |
| `npm run build` | Construye la versión final |
| `npm run db:migrate` | Actualiza la base de datos de `DATABASE_URL` |
| `npm run admin:password -- usuario` | Pone una contraseña nueva a alguien. Es la salida si el dueño olvida la suya |

## Cambiar cosas de la web

| Para cambiar | Edita |
| --- | --- |
| Dirección, teléfono, WhatsApp, horario, Instagram, nombres de los precios | `src/content/gym.ts` |
| Las palabras de cada escena | `src/content/scenes.ts` |
| Cámara, luz y enfoque de cada escena | `src/film/set/shots.ts` |
| Qué discos se ponen, y cuándo | `src/film/load.ts` |
| Colores | `src/app/globals.css` |
| Logo | reemplaza `public/brand/dipe-logo-white.svg` |

Los precios y los mensajes de WhatsApp se cambian desde `/admin`. Si cambias algo
en `src/film/set` o el orden de las escenas, vuelve a tomar las fotos fijas con
`npm run stills` (instrucciones al principio de `tools/stills.mjs`).

## Lo que falta del gimnasio

1. **El logo original en vector** (AI, EPS, SVG o PDF), en blanco y en negro. El
   archivo recibido mide 150 × 150 px. `public/brand/dipe-logo-*.svg` es un calco
   hecho a partir de él: al reemplazar esos dos archivos no cambia nada más.
2. **Un símbolo cuadrado** para la pestaña del navegador y el icono del teléfono.
3. **Confirmar** el horario, la dirección y que el 829-909-3106 es el WhatsApp.
   Salen de Instagram y de Google Maps.
4. **Confirmar** si los RD$1,100 de la inscripción incluyen el primer mes. La
   administración la vende así; la web solo dice «Inscripción».

## Licencias

Tipografía Archivo: SIL Open Font License, `src/fonts/OFL.txt`.
