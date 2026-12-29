# DIPE Fitness Center

La web pública del gimnasio y su área administrativa, en un solo proyecto.

- **La web**, en `/`: una película de ocho escenas sobre una barra que se va
  cargando. Se recorre con el scroll y termina con 405 libras y nadie debajo:
  *Solo faltas tú.*
- **La administración**, en `/admin`: clientes, membresías, entradas, cobros,
  vencimientos y avisos por WhatsApp. Ninguna página enlaza con ella: se entra
  escribiendo la dirección.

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
5. Crea los planes, importa la lista de clientes y añade a tu equipo.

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

## Quién puede hacer qué

| | Recepción | Dueño |
| --- | --- | --- |
| Marcar entradas, registrar y editar clientes | Sí | Sí |
| Vender, renovar y cobrar al precio del plan | Sí | Sí |
| Avisar por WhatsApp | Sí | Sí |
| Ver la caja | Solo la de hoy | Cualquier día y mes |
| Cambiar precios, fechas de vencimiento y anular pagos | No | Sí, con motivo |
| Planes, mensajes, personal, importar y descargar listas | No | Sí |

Los pagos nunca se borran ni se modifican. Se anulan, y queda escrito quién,
cuándo y por qué.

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
| Dirección, teléfono, WhatsApp, horario, Instagram | `src/content/gym.ts` |
| Las palabras de cada escena | `src/content/scenes.ts` |
| Cámara, luz y enfoque de cada escena | `src/film/set/shots.ts` |
| Qué discos se ponen, y cuándo | `src/film/load.ts` |
| Colores | `src/app/globals.css` |
| Logo | reemplaza `public/brand/dipe-logo-white.svg` |

Los planes, precios y mensajes de WhatsApp se cambian desde `/admin`, sin tocar
código. Si cambias algo en `src/film/set`, vuelve a tomar las fotos fijas con
`npm run stills` (instrucciones al principio de `tools/stills.mjs`).

## Lo que falta del gimnasio

1. **El logo original en vector** (AI, EPS, SVG o PDF), en blanco y en negro. El
   archivo recibido mide 150 × 150 px. `public/brand/dipe-logo-*.svg` es un calco
   hecho a partir de él: al reemplazar esos dos archivos no cambia nada más.
2. **Un símbolo cuadrado** para la pestaña del navegador y el icono del teléfono.
3. **Confirmar** el horario, la dirección y que el 829-909-3106 es el WhatsApp.
   Salen de Instagram y de Google Maps.

## Licencias

Tipografía Archivo: SIL Open Font License, `src/fonts/OFL.txt`.
