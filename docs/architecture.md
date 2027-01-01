# Cómo está hecho

Un proyecto, dos áreas que no se mezclan. La web nunca carga código de la
administración, y la administración nunca carga la película.

```
src/
  app/
    (site)/page.tsx       La web pública. HTML estático.
    (admin)/admin/        La administración. Se genera en cada visita.
      entrar, instalar    Las dos pantallas sin sesión.
      (panel)/            Todo lo demás.
      buscar, exportar    Respuestas en JSON y CSV.
  content/                Los datos del gimnasio y los textos de la web.
  film/                   La película.
  admin/                  Piezas de pantalla de la administración.
    actions/              Lo que pasa al pulsar un botón. Lee el formulario y llama a server/gym.
  server/
    gym/                  Las reglas del negocio. Aquí se decide todo.
    auth/                 Cuentas, contraseñas y sesiones.
    db/                   La conexión.
  lib/                    Fechas, dinero, teléfonos, membresías. Funciones puras.
netlify/database/migrations/  Las tablas, en SQL.
tests/                    Las reglas, comprobadas contra un PostgreSQL de verdad.
tools/                    Órdenes para la terminal.
```

## La web

**La imagen depende de un solo número.** El cabezal va de 0 a 8. La cámara, las
luces, los discos y el magnesio salen de él, y por eso volver atrás es la película
al revés y cada escena tiene un principio y un final exactos.

**La película se dibuja, no se filma.** El gimnasio todavía no tiene video. El
escenario son unos 160 KB de código, nítido a cualquier tamaño y encuadrado aparte
para teléfonos. Cuando haya video, puede reemplazar escenas una por una.

**La calidad se ajusta al equipo.** `projector.ts` reconoce las tarjetas gráficas
integradas y baja la resolución mientras la cámara se mueve; al parar, dibuja un
último cuadro a tamaño completo. Si ni así va fluido, quedan las fotos fijas.

**Las palabras son HTML primero.** Buscadores, lectores de pantalla y teléfonos
lentos reciben todo el contenido.

**Los precios son lo único que la web toma de la base de datos.** La portada se
dibuja al publicar y se guarda; al guardar un plan en la administración se vuelve
a dibujar. Así una visita nunca espera por la base de datos. Si esta falta o no
responde, `server/gym/prices.ts` usa los importes de `content/gym.ts` y lo intenta
de nuevo a los cinco minutos.

## La administración

### Reglas que no conviene cambiar

- **Las fechas son días, no instantes.** Un vencimiento es el texto `2027-01-29`,
  contado con el reloj de Santo Domingo. Nadie vence a las 8 de la noche porque el
  servidor esté en otra zona.
- **Un mes termina el mismo día del mes siguiente**, y ese día todavía se puede
  entrenar. Quien paga el 31 vence el 28 de febrero y vuelve al 31 en marzo.
- **Renovar antes no quita días:** la membresía nueva empieza donde termina la
  anterior. Renovar tarde empieza hoy.
- **«Vencido» no se guarda en ningún sitio.** Se calcula al mirar, así nunca queda
  desactualizado.
- **Cada cliente tiene una sola cuenta.** Suma lo que entregó y resta lo que
  compró: días, mensualidades, un agua. Lo que sobra es su fondo; por debajo de
  cero, su deuda. El saldo tampoco se guarda, se suma cada vez.
- **Un pase por día no es una mensualidad corta.** Vale ese día y no dice nada de
  mañana. Quien paga así no vence ni recibe avisos. Un cliente pasa solo de «por
  mes» a «por día» si compra un día cuando su mes terminó hace más de 30, y vuelve
  al comprar otra mensualidad.
- **El botón de cobrar el día solo cobra el día.** Usa el fondo primero y pide lo
  que falte. Una deuda vieja se muestra, pero se cobra aparte, en la ficha.
- **El dinero son centavos enteros.** Nunca decimales.
- **Los pagos y las ventas no se editan ni se borran, solo se anulan.** Lo garantiza
  la propia base de datos, no solo la pantalla.
- **Lo vendido se queda como se vendió.** Cambiar un plan o un producto no toca lo
  anterior.
- **Una venta se paga en el momento o va a la cuenta de un cliente, nunca las dos.**
  Pagada, entra en la caja. A cuenta, se anota en `sales` y en `adjustments` con el
  mismo `request_id`, y anular una anula la otra. La caja solo cuenta dinero que
  entró.
- **No hay inventario.** Una venta dice qué salió, no cuánto queda.
- **Se cobra el precio que se vio.** Si un producto cambia de precio con la venta
  abierta, se avisa y se muestra el nuevo total antes de guardar nada.
- **Pulsar dos veces cobra una.** Cada cobro lleva un número único que se genera al
  abrir la página, o al cambiar lo que hay en la venta.
- **Si se cae la conexión, la pantalla se queda como estaba.** Todo lo que llama al
  servidor desde el navegador pasa por `admin/attempt.ts`, que lo convierte en un
  mensaje. Sin él, React cambia la página por la de error y se pierde lo escrito.

### El Excel del gimnasio

`server/gym/sheet.ts` convierte las filas en clientes sin tocar la base de datos, y
`server/gym/import.ts` los guarda, todos o ninguno. Encuentra las columnas por sus
títulos, así que aguanta que alguien las mueva o añada otra.

Al confirmar, el archivo se vuelve a leer desde cero: lo que se guarda nunca
depende de lo que la pantalla decía. Deshacer borra solo a los clientes que nadie
ha tocado. Quien ya pagó, entró o cambió algo se queda.

### Seguridad

- No hay enlaces a `/admin`, no aparece en `robots.txt` ni en el mapa del sitio, y
  pide a los buscadores que no lo indexen. Eso evita curiosos. Lo que protege son
  las cuentas.
- Cada página y cada acción comprueban la sesión y el permiso antes de leer nada.
- De las contraseñas se guarda solo una huella (scrypt), y de las sesiones también.
- Cinco intentos fallidos bloquean ese usuario en ese lugar por 15 minutos.
- Quitar el acceso a alguien, o cambiarle la contraseña, cierra su sesión al
  momento.
- La primera cuenta pide un código que solo conoce quien administra Netlify.

### WhatsApp

Hoy, «Avisar» abre WhatsApp con el mensaje escrito y una persona lo envía. No
cuesta nada, no necesita permisos de Meta y queda anotado a quién se avisó. Los
mensajes se editan en `/admin/mensajes`.

Para que salgan solos hace falta la API de WhatsApp Business:

- Los avisos que empieza el gimnasio tienen que usar plantillas aprobadas por Meta.
- Meta cobra por mensaje. Hay que mirar las tarifas vigentes antes de decidir.
- El número tiene que estar en WhatsApp **Business**. Puede seguir en el teléfono
  y en el sistema a la vez si se conecta a través de un socio de Meta.

El sitio ya está preparado: `server/gym/messages.ts` sabe a quién le toca aviso y
con qué texto, y guarda quién aceptó recibirlos. Faltaría una tarea diaria que
recorra esa lista.

### Tablas

| Tabla | Guarda |
| --- | --- |
| `members` | Nombre, teléfono, tanda, permiso de WhatsApp, cumpleaños, emergencia, notas |
| `plans` | Nombre, precio, duración |
| `memberships` | Lo vendido, mensualidades y días: plan, precio y fechas tal como eran |
| `payments` | Dinero recibido: monto, forma de pago, quién cobró, y si se anuló, quién y por qué |
| `adjustments` | Lo que mueve la cuenta sin que entre dinero: consumos y saldos del Excel |
| `products` | Lo que se vende a un solo precio: nombre y precio |
| `sales`, `sale_items` | Cada venta, cómo se pagó o a la cuenta de quién fue, y lo que llevaba |
| `check_ins` | Cada entrada y cómo estaba el cliente al entrar. Las del Excel no traen hora |
| `imports` | Los archivos importados, para poder deshacerlos |
| `messages` | Los avisos preparados |
| `staff`, `sessions`, `login_attempts` | Cuentas, sesiones e intentos |
| `settings`, `activity` | Mensajes editados y registro de cambios delicados |

La vista `takings` junta los pagos y las ventas cobradas. De ella salen la caja, los
ingresos por mes y lo cobrado hoy.

Para cambiar una tabla se añade un archivo nuevo en `netlify/database/migrations`,
con la fecha delante. Los que ya se aplicaron no se tocan: la orden que los aplica
se niega a seguir si uno cambió.
