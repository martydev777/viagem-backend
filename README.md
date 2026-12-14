# VIAGEM — Backend

## Descripción

VIAGEM es una aplicación de billetera multidivisa simulada,
diseñada para viajeros que necesitan gestionar diferentes
monedas desde una única plataforma.

Permite administrar saldos en ARS, USD y EUR, realizar
depósitos simulados, comprar y vender divisas, intercambiar
monedas, transferir fondos entre usuarios y consultar
el historial de movimientos.

El backend gestiona la lógica de negocio, la persistencia
de datos, la autenticación y la comunicación con el frontend
mediante una API REST.

Proyecto Final — Full Stack Developer — Henry.

## Tecnologías utilizadas

- Node.js
- Express
- TypeScript
- PostgreSQL
- Railway
- Swagger / OpenAPI 3.0
- Git y GitHub
- dotenv
- CORS
- bcrypt
- JSON Web Token (JWT)
- node-postgres (pg)
- Vitest
- Frankfurter API
- ExchangeRate-API

## Instalación

Clonar el repositorio:

```bash
git clone https://github.com/martydev777/viagem-backend.git
```

Ingresar al directorio del proyecto:

```bash
cd viagem-backend
```

Instalar las dependencias:

```bash
npm ci
```

## Variables de entorno

Crear un archivo `.env` en la raíz del proyecto,
utilizando `.env.example` como referencia.

```env
PORT=3000
DATABASE_URL=
JWT_SECRET=
JWT_EXPIRES_IN=1h
```

| Variable | Descripción |
| --- | --- |
| PORT | Puerto del servidor. |
| DATABASE_URL | Cadena de conexión a PostgreSQL. |
| JWT_SECRET | Clave secreta para firmar los tokens JWT. |
| JWT_EXPIRES_IN | Tiempo de expiración del token. |

Las credenciales y claves secretas no deben compartirse
públicamente ni subirse al repositorio.

Para el desarrollo local se recomienda utilizar una base
de datos independiente de la base de producción.

## Configuración de la base de datos

El proyecto utiliza PostgreSQL.

Los scripts SQL se encuentran en el directorio
`src/database/`.

Para configurar una base de datos nueva, ejecutar los
scripts en el siguiente orden:

| Orden | Archivo | Finalidad |
| --- | --- | --- |
| 000 | 000_create_users.sql | Creación de usuarios. |
| 001 | 001_create_wallets.sql | Creación de billeteras. |
| 002 | 002_create_balances.sql | Creación de saldos. |
| 003 | 003_create_transactions.sql | Creación de movimientos. |
| 004 | 004_create_indexes.sql | Índices de historial. |
| 005 | 005_backfill_wallets.sql | Inicialización de billeteras de usuarios existentes. |
| 006 | 006_support_transfers.sql | Incorporación de transferencias entre usuarios. |

### Ejecución mediante PostgreSQL

Conectarse a la base de datos correspondiente utilizando
psql y ejecutar los scripts desde la raíz del repositorio:

```sql
\set ON_ERROR_STOP on
\i src/database/000_create_users.sql
\i src/database/001_create_wallets.sql
\i src/database/002_create_balances.sql
\i src/database/003_create_transactions.sql
\i src/database/004_create_indexes.sql
\i src/database/005_backfill_wallets.sql
\i src/database/006_support_transfers.sql
```

### Actualización de bases de datos existentes

Si la base de datos ya contiene las tablas principales,
no es necesario volver a ejecutar todos los scripts.

Se deben identificar y ejecutar únicamente las migraciones
pendientes, respetando su orden.

La migración 005 inicializa las billeteras, los saldos y
los depósitos iniciales de las cuentas existentes según
las condiciones definidas en el script.

La migración 006 incorpora:

- La columna counterparty_wallet_id.
- La columna transfer_id.
- Los tipos transfer_sent y transfer_received.
- Restricciones de integridad para transferencias.
- Un índice único para evitar movimientos duplicados
  de una misma transferencia.

La migración 006 debe ejecutarse una sola vez.

### Solución de problemas

Si GET /transactions devuelve el siguiente error:

```text
column t.counterparty_wallet_id does not exist
```

Verificar que la migración 006 se haya ejecutado en la
misma base de datos utilizada por el backend.

Para comprobar las columnas disponibles:

```sql
SELECT column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'transactions';
```

Antes de aplicar migraciones en producción, verificar
el esquema existente, revisar los datos y realizar
una copia de seguridad.

## Ejecución del proyecto

### Modo desarrollo

```bash
npm run dev
```

### Compilación

```bash
npm run build
```

### Modo producción

```bash
npm start
```

### Pruebas automatizadas

```bash
npm test
```

## Arquitectura del backend

El backend utiliza una arquitectura modular que separa
las responsabilidades de cada componente.

```text
src/
├── config/
├── controllers/
├── database/
├── middlewares/
├── routes/
├── services/
├── utils/
├── app.ts
└── index.ts
```

- Routes: definición de endpoints.
- Controllers: validación de solicitudes y respuestas HTTP.
- Services: lógica de negocio y acceso a datos.
- Middlewares: autenticación y protección de rutas.
- Config: configuración de PostgreSQL y Swagger.
- Utils: funciones auxiliares y cálculos monetarios.
- Database: scripts SQL y migraciones.

Esta organización facilita el mantenimiento, las pruebas
automatizadas y la incorporación de nuevas funcionalidades.

## Modelo de datos

### Tablas principales

| Tabla | Descripción |
| --- | --- |
| users | Información y credenciales de los usuarios. |
| wallets | Billeteras asociadas a los usuarios. |
| balances | Saldos disponibles por moneda. |
| transactions | Historial de operaciones financieras. |

### Relaciones

- Un usuario puede tener una única billetera.
- Una billetera pertenece a un usuario.
- Una billetera puede tener múltiples saldos.
- Una billetera puede tener múltiples transacciones.
- Cada moneda es única dentro de una misma billetera.
- Una transferencia relaciona dos billeteras.

### Modelo relacional

```text
users
  |
  | 1:1
  |
wallets
  |
  |--- 1:N --- balances
  |
  |--- 1:N --- transactions
                  |
                  | counterparty_wallet_id
                  |
                  +--- wallets
```

## Funcionalidades

### Registro y autenticación

Al registrarse, cada usuario obtiene automáticamente
una billetera con los siguientes saldos iniciales:

| Moneda | Saldo inicial |
| --- | ---: |
| ARS | 0 |
| USD | 1000 |
| EUR | 0 |

El depósito inicial de USD 1000 es simulado y queda
registrado en el historial de movimientos.

La creación del usuario, su billetera, los saldos y
el depósito inicial se realiza dentro de una misma
transacción de PostgreSQL.

### Depósitos

Permiten incrementar el saldo de una moneda admitida
y registrar el movimiento correspondiente.

Se valida que el importe sea positivo y tenga como
máximo dos decimales.

La actualización del saldo y el registro del movimiento
se realizan de manera atómica.

### Cotizaciones

El sistema consulta tasas de cambio mediante:

- Frankfurter API como proveedor principal.
- ExchangeRate-API como proveedor de respaldo.

Las cotizaciones se almacenan temporalmente en una
caché en memoria para reducir las consultas externas.

Si el proveedor principal falla, se utiliza el proveedor
de respaldo.

Si ambos proveedores fallan, se puede utilizar una
cotización previamente almacenada dentro del período
de validez establecido.

### Conversiones

El sistema admite tres tipos de conversiones:

| Operación | Descripción |
| --- | --- |
| buy | Compra de moneda extranjera utilizando ARS. |
| sell | Venta de moneda extranjera para obtener ARS. |
| swap | Intercambio entre monedas extranjeras. |

Antes de confirmar una conversión, el usuario puede
consultar una vista previa con la cotización y el
importe resultante.

Al confirmar la operación, el backend verifica que
la cotización enviada coincida con la cotización vigente.

Si la tasa cambió, responde con HTTP 409 y una nueva
vista previa, sin modificar los saldos.

También se verifica que el usuario disponga de fondos
suficientes para realizar la operación.

### Transferencias

Los usuarios pueden transferir fondos a otras billeteras
utilizando el correo electrónico del destinatario.

Se valida:

- Existencia del destinatario.
- Existencia de ambas billeteras.
- Moneda admitida.
- Importe positivo.
- Fondos suficientes.
- Que el destinatario no sea el propio usuario.

Cada transferencia genera dos movimientos:

- transfer_sent: movimiento del emisor.
- transfer_received: movimiento del destinatario.

Ambos movimientos comparten un identificador transfer_id.

La actualización de ambos saldos y el registro de los
dos movimientos se realizan dentro de una única
transacción de PostgreSQL.

### Historial

El usuario autenticado puede consultar exclusivamente
los movimientos de su propia billetera.

El historial admite:

- Filtro por tipo de operación.
- Filtro por moneda.
- Paginación mediante limit y offset.
- Orden descendente por fecha de creación.
- Identificación de transferencias enviadas y recibidas.

## API REST

### Endpoints disponibles

| Método | Endpoint | Descripción | Autenticación |
| --- | --- | --- | --- |
| GET | /health | Estado del servidor y PostgreSQL. | No |
| POST | /auth/register | Registrar un usuario. | No |
| POST | /auth/login | Iniciar sesión. | No |
| GET | /auth/me | Consultar usuario autenticado. | JWT |
| GET | /wallet | Consultar billetera y saldos. | JWT |
| POST | /wallet/deposit | Realizar un depósito simulado. | JWT |
| GET | /rates | Consultar una cotización. | No |
| GET | /rates/preview | Consultar una vista previa. | No |
| POST | /transactions | Confirmar una conversión. | JWT |
| GET | /transactions | Consultar historial. | JWT |
| POST | /transactions/transfer | Transferir fondos. | JWT |

### Health Check

```http
GET /health
```

Respuesta esperada:

```json
{
  "status": "ok",
  "database": "connected"
}
```

### Ejemplo de depósito

```http
POST /wallet/deposit
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "currency": "USD",
  "amount": 200
}
```

### Ejemplo de vista previa

```http
GET /rates/preview?from=USD&to=EUR&amount=100
```

### Ejemplo de conversión

```http
POST /transactions
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "from": "USD",
  "to": "EUR",
  "amount": 100,
  "rate": 0.92
}
```

La tasa utilizada en este ejemplo es ilustrativa.
El cliente debe enviar la tasa obtenida previamente
desde el endpoint de vista previa.

### Ejemplo de transferencia

```http
POST /transactions/transfer
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "recipientEmail": "destinatario@example.com",
  "currency": "USD",
  "amount": 100
}
```

### Ejemplo de historial

```http
GET /transactions?operation=deposit&currency=USD&limit=20&offset=0
Authorization: Bearer <token>
```

### Contrato de API y persistencia

El formato de respuesta de la API es independiente
de la representación interna de PostgreSQL.

Por ejemplo, un depósito se almacena utilizando
from_currency para identificar la moneda depositada.

Sin embargo, para respetar el contrato de API,
el movimiento se devuelve de la siguiente manera:

```json
{
  "operation": "deposit",
  "from": null,
  "to": "USD",
  "amount": 1000,
  "converted": 1000,
  "rate": null
}
```

Esta transformación permite mantener la compatibilidad
con el modelo de datos, el depósito inicial y el
script de inicialización de billeteras existentes.

## Decisiones técnicas

### PostgreSQL

Se utiliza PostgreSQL por su capacidad para gestionar
datos relacionales, garantizar la integridad de la
información y ejecutar operaciones transaccionales.

### Separación de usuarios y billeteras

Permite distinguir los datos personales de los usuarios
de la información asociada a sus fondos.

La restricción UNIQUE sobre user_id garantiza que
cada usuario tenga como máximo una billetera.

### Balances independientes por moneda

Cada saldo se almacena en una fila independiente.

La restricción UNIQUE (wallet_id, currency) evita
la duplicación de saldos para una misma moneda.

### Precisión monetaria

Los importes se almacenan utilizando NUMERIC(18,2)
y las tasas de cambio mediante NUMERIC(20,10).

Se utiliza BigInt para realizar los cálculos de
conversión con aritmética entera escalada y aplicar
redondeo half-up a dos decimales.

Esto reduce los errores asociados a la aritmética
de punto flotante durante las conversiones.

### Atomicidad

Las operaciones financieras utilizan transacciones SQL
mediante BEGIN, COMMIT y ROLLBACK.

Si alguna consulta falla, se revierten los cambios
realizados dentro de la transacción.

Esto evita que se actualice un saldo sin registrar
su movimiento correspondiente.

### Control de concurrencia

Se utilizan bloqueos de filas mediante FOR NO KEY UPDATE
para coordinar las operaciones sobre una misma billetera.

Las transferencias bloquean las billeteras siguiendo
un orden consistente para reducir el riesgo de deadlocks.

Los débitos también incluyen una condición SQL que
verifica la disponibilidad de fondos.

### Trazabilidad

Los movimientos financieros se almacenan en una tabla
independiente de los saldos.

No se exponen endpoints para editar o eliminar
transacciones financieras.

Las transferencias conservan un identificador compartido
que permite relacionar los movimientos de ambas billeteras.

### Identificadores UUID

Las claves primarias utilizan UUID para identificar
de manera única los registros.

### Integridad de los datos

Se utilizan:

- Claves primarias.
- Claves foráneas.
- Restricciones UNIQUE.
- Restricciones NOT NULL.
- Restricciones CHECK.

Estas restricciones permiten prevenir relaciones
inválidas, registros duplicados, saldos negativos
e importes incorrectos.

### Índices

Se utiliza un índice compuesto sobre wallet_id y
created_at para optimizar las consultas del historial.

También se utiliza un índice único sobre transfer_id
y type para evitar movimientos duplicados de una
misma transferencia.

## Seguridad

Las contraseñas se almacenan mediante hashes generados
con bcrypt.

El inicio de sesión genera un token JWT con tiempo
de expiración.

Las rutas protegidas requieren el encabezado:

```http
Authorization: Bearer <token>
```

El middleware de autenticación verifica la validez
del token antes de permitir el acceso.

Las operaciones financieras identifican al usuario
mediante el token y no mediante un identificador
enviado por el cliente.

Las consultas SQL utilizan parámetros para reducir
el riesgo de inyección SQL.

Las credenciales se administran mediante variables
de entorno.

## Documentación de la API

La documentación interactiva utiliza Swagger y
OpenAPI 3.0.

Entorno local:

http://localhost:3000/api-docs

Entorno de producción:

https://viagem-backend-production.up.railway.app/api-docs

Swagger permite consultar los endpoints, revisar
los parámetros y probar las operaciones sin depender
del frontend.

## Testing

El proyecto utiliza Vitest para automatizar las pruebas.

```bash
npm test
```

Para verificar la compilación de TypeScript:

```bash
npm run build
```

Las pruebas incluyen autenticación, contraseñas,
cotizaciones, proveedores de respaldo y cálculos
monetarios.

La ampliación de las pruebas de operaciones financieras,
controladores e integración con PostgreSQL se desarrolla
en la rama feature/transactions-tests.

## Despliegue

El backend y PostgreSQL están alojados en Railway
como servicios independientes.

URL pública del backend:

https://viagem-backend-production.up.railway.app

El servicio del backend está vinculado a la rama main.

Las variables de entorno de producción se administran
desde Railway.

Antes de desplegar una versión que requiera cambios
en el esquema de datos, se deben aplicar las
migraciones correspondientes.

## Control de versiones

- main: versión de producción.
- develop: integración de funcionalidades.
- feature/*: desarrollo de funcionalidades individuales.

Los cambios se integran mediante Pull Requests,
facilitando la revisión del código y el trabajo
colaborativo.

## Estado del proyecto

### Funcionalidades implementadas en el código

- [x] Servidor Express con TypeScript.
- [x] Conexión con PostgreSQL.
- [x] Modelo relacional.
- [x] Registro e inicio de sesión.
- [x] Autenticación mediante JWT.
- [x] Creación automática de billeteras.
- [x] Saldos multidivisa.
- [x] Depósito inicial simulado.
- [x] Depósitos adicionales.
- [x] Cotizaciones con proveedor de respaldo.
- [x] Caché de cotizaciones.
- [x] Vista previa de conversiones.
- [x] Compra y venta de divisas.
- [x] Intercambio de monedas.
- [x] Transferencias entre usuarios.
- [x] Historial de movimientos.
- [x] Filtros y paginación.
- [x] Control de cotización.
- [x] Validación de fondos.
- [x] Atomicidad de operaciones financieras.
- [x] Documentación Swagger.

### Pendientes de integración y verificación final

- [ ] Integración de las pruebas financieras automatizadas.
- [ ] Notificaciones por correo electrónico mediante AWS SES.
- [ ] Verificación de migraciones en producción.
- [ ] Verificación del despliegue final.
- [ ] Pruebas completas de integración con el frontend.
- [ ] Revisión final de seguridad de las dependencias.

## Proyecto académico

Proyecto Final — Full Stack Developer — Henry.

VIAGEM es una aplicación académica de simulación
financiera. No administra dinero real ni ejecuta
operaciones financieras reales.

