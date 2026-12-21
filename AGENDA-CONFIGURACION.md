# Agenda de Simón: bot de Telegram + panel con Google

Simón anota sus cortes en un bot de Telegram y los ve en un panel privado:
**barber-chirino.vercel.app/admin/**. Al panel se entra con Google y solo pueden
entrar los correos autorizados.

Todo es gratis. Se hace una sola vez y toma unos 20 minutos.

---

## 1. Crear el bot en Telegram

1. En Telegram, busca **@BotFather** y escríbele `/newbot`.
2. Nombre: `Agenda Barber Chirino`. Usuario: uno que termine en `bot`, por ejemplo `agenda_chirino_bot`.
3. BotFather te da un **token** (algo como `123456:ABC-xyz...`). Guárdalo: es la clave del bot y no se comparte.

## 2. Conectar la base de datos en Vercel

1. Entra a vercel.com, abre el proyecto **barber-chirino** y ve a la pestaña **Storage**.
2. Elige **Upstash for Redis** (plan gratis) y conéctala al proyecto.
3. Vercel agrega solo las variables `KV_REST_API_URL` y `KV_REST_API_TOKEN`. No hay que copiarlas.

## 3. Crear el inicio de sesión con Google

1. Entra a console.cloud.google.com y crea un proyecto (por ejemplo, "Barber Chirino").
2. Ve a **APIs y servicios → Pantalla de consentimiento de OAuth**. Elige **Externo** y completa el nombre de la app y tu correo.
3. Ve a **Credenciales → Crear credenciales → ID de cliente de OAuth**:
   - Tipo: **Aplicación web**
   - Orígenes de JavaScript autorizados: `https://barber-chirino.vercel.app`
4. Copia el **ID de cliente** (termina en `.apps.googleusercontent.com`).

## 4. Variables en Vercel

Ve a **Settings → Environment Variables** y agrega estas:

| Variable | Valor |
|---|---|
| `GOOGLE_CLIENT_ID` | El ID de cliente del paso 3 |
| `ADMIN_EMAILS` | Correos que pueden entrar, separados por coma. Ej: `simon@gmail.com,papa@gmail.com` |
| `SESSION_SECRET` | Texto al azar largo (ver abajo) |
| `TELEGRAM_BOT_TOKEN` | El token del paso 1 |
| `TELEGRAM_WEBHOOK_SECRET` | Otro texto al azar (ver abajo) |
| `CRON_SECRET` | Otro texto al azar (ver abajo) |

Para generar cada texto al azar, ejecuta esto en la terminal (una vez por variable):

```bash
openssl rand -hex 32
```

## 5. Publicar y conectar el bot

1. Sube los cambios (`git push`). Si ya estaban subidos, haz **Redeploy** en Vercel para que lea las variables nuevas.
2. Abre **barber-chirino.vercel.app/admin/** y entra con tu Google.
3. Con la sesión abierta, entra una vez a **barber-chirino.vercel.app/api/setup**. Debe mostrar `"ok": true`; eso conecta el bot con la web.

## 6. Conectar el Telegram de Simón

No hay que tocar Vercel: se hace desde el panel, con un código.

1. En el panel, ve a **Telegram** (menú lateral) y toca **Conectar cuenta**.
2. Aparece un código de 6 números que dura 10 minutos.
3. Simón toca **Abrir en Telegram** (o abre el bot y le manda el código).
4. El bot responde "¡Listo!" y la cuenta aparece en **Cuentas conectadas**. Desde ahí también se le puede quitar el acceso.

Cada código sirve una sola vez, y después de 5 intentos fallidos el bot bloquea esa cuenta por 15 minutos. Quien no esté conectado no puede ver ni anotar nada.

(Opcional: `TELEGRAM_ALLOWED_IDS` en Vercel sigue funcionando para dar acceso fijo a IDs específicos.)

---

## Cómo se usa el bot

En un solo mensaje:

- `Matías mañana 15:30 corte`
- `Benja hoy 17 corte y cejas`
- `Tomás sábado 11:00 mechas`
- `Diego 24/12 16:00 corte 7000` (cuando el precio es distinto)

También se puede escribir solo el nombre, o tocar **➕ Nuevo corte**, y el bot pregunta el día, la hora y el servicio con botones.

Cuando termina un corte, se toca **✅ Hecho y cobrado** y se suma a las ganancias.

- `/hoy`, `/manana`, `/semana`: ver la agenda
- `/ganancias`: cuánto lleva hoy, esta semana y este mes
- Todos los días a las 8:00 (hora de Chile en verano), el bot manda la agenda del día si hay cortes anotados.

## El panel (/admin/)

Tiene un menú lateral (en el celular, una barra abajo) con cuatro secciones:

- **Agenda:** ganado hoy, esta semana, este mes y lo que falta cobrar; la semana con los cortes de cada día, para crear, editar, marcar como hecho, cancelar o borrar
- **Ganancias:** total del mes, cantidad de servicios, ticket promedio, gráfico por día, totales por servicio y mejores clientes, y descarga del mes en Excel (CSV)
- **Clientes:** cada cliente con sus visitas, servicio favorito, última visita y total gastado, con buscador
- **Telegram:** conectar o quitar cuentas del bot

Se actualiza solo cada 20 segundos, así que lo que se anota en Telegram aparece sin recargar. En el celular se puede **agregar a la pantalla de inicio** y queda como app.

## Notas

- **Edad:** Google y Telegram tienen edad mínima para tener cuenta propia. Como Simón tiene 12 años, puede usar una cuenta supervisada (Family Link) o la de un adulto. Si usa una cuenta supervisada de Google, quizás haya que permitir el inicio de sesión en esta web desde Family Link.
- **Precios:** el bot los toma de `api/_lib/core.js` (`SERVICIOS`). La página pública los tiene en `index.html` y `js/main.js`.
- **Probar en local, sin Google ni Telegram:** ejecuta `node scripts/dev-server.js` y abre `http://localhost:5180/admin/`. Ahí aparece un botón de modo prueba y los datos se borran al cerrar.
