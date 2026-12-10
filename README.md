# VIAGEM — Backend

## Descripción

VIAGEM es una aplicación de billetera multidivisa simulada,
diseñada para viajeros que necesitan gestionar diferentes
monedas desde una única plataforma.

El backend se encarga de gestionar la lógica de negocio,
la comunicación con la base de datos y los servicios
consumidos por el frontend mediante una API REST.

Este proyecto forma parte del Proyecto Final de la carrera
Full Stack Developer de Henry.

## Tecnologías utilizadas

- Node.js
- Express
- TypeScript
- PostgreSQL
- Railway
- Swagger / OpenAPI
- Git y GitHub
- dotenv
- CORS
- bcrypt
- JSON Web Token (JWT)
- node-postgres (pg)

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
npm install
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

## Arquitectura del backend

El backend utiliza una arquitectura modular que separa
las responsabilidades de cada componente.

- Routes: definición de endpoints.
- Controllers: gestión de solicitudes y respuestas HTTP.
- Services: lógica de negocio y acceso a datos.
- Middlewares: autenticación y protección de rutas.
- Config: configuración de la base de datos y Swagger.
- Utils: funciones auxiliares para contraseñas y tokens.
- Database: scripts SQL de creación del modelo relacional.

Esta organización facilita el mantenimiento, la escalabilidad
y la incorporación de nuevas funcionalidades.

## Base de datos

El proyecto utiliza PostgreSQL, alojado en Railway.

### Tablas

| Tabla | Descripción |
| --- | --- |
| users | Información y credenciales de los usuarios. |
| wallets | Billeteras asociadas a los usuarios. |
| balances | Saldos disponibles por moneda. |
| transactions | Registro de movimientos y conversiones. |

### Relaciones

- Un usuario puede tener una única billetera.
- Una billetera pertenece a un usuario.
- Una billetera puede tener múltiples saldos.
- Una billetera puede tener múltiples transacciones.
- Cada moneda es única dentro de una misma billetera.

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
```

### Decisiones de diseño

#### PostgreSQL como base de datos

Se eligió PostgreSQL por su capacidad para gestionar
datos relacionales, garantizar la integridad de la
información y soportar operaciones transaccionales.

Estas características son especialmente importantes
en una aplicación que administra saldos y movimientos
monetarios simulados.

#### Separación entre users y wallets

La separación permite distinguir los datos personales
del usuario de la información asociada a su billetera.

Actualmente, la restricción UNIQUE sobre user_id garantiza
una única billetera por usuario. El modelo permite plantear
una futura ampliación a múltiples billeteras mediante
la modificación de esta restricción.

#### Balances independientes por moneda

Cada saldo se almacena en una fila independiente,
asociada a una billetera y una moneda.

Esto permite incorporar nuevas monedas sin modificar
la estructura de la tabla.

La restricción UNIQUE (wallet_id, currency) evita
la existencia de saldos duplicados para una misma moneda
dentro de una billetera.

#### Uso de NUMERIC para importes monetarios

Se utiliza NUMERIC en lugar de FLOAT para almacenar
importes y tasas de cambio con precisión decimal.

Esto permite evitar los errores de representación
propios de los tipos de punto flotante.

#### Registro de transacciones

La tabla transactions está diseñada para registrar
los depósitos, retiros y conversiones de monedas.

Su separación de la tabla balances facilita la consulta
del historial de movimientos y la trazabilidad de
las operaciones.

#### Uso de identificadores UUID

Las claves primarias utilizan UUID para identificar
de manera única los registros y facilitar una futura
escalabilidad del sistema.

#### Integridad de los datos

El modelo utiliza claves primarias, claves foráneas
y restricciones UNIQUE, NOT NULL y CHECK.

Estas restricciones permiten prevenir registros
duplicados, relaciones inválidas, saldos negativos
y operaciones con importes incorrectos.

#### Índices y rendimiento

Se incorpora un índice compuesto sobre wallet_id
y created_at en la tabla transactions.

Este índice está orientado a optimizar las consultas
del historial de movimientos por billetera,
ordenadas desde la transacción más reciente.

### Scripts SQL

Los scripts se encuentran en el directorio
`src/database/`.

Deben ejecutarse en el siguiente orden:

1. 000_create_users.sql
2. 001_create_wallets.sql
3. 002_create_balances.sql
4. 003_create_transactions.sql
5. 004_create_indexes.sql

## API REST

### Endpoints disponibles

| Método | Endpoint | Descripción | Autenticación |
| --- | --- | --- | --- |
| GET | /health | Verificar el servidor y la conexión a PostgreSQL. | No |
| POST | /auth/register | Registrar un usuario. | No |
| POST | /auth/login | Iniciar sesión y obtener un token JWT. | No |
| GET | /auth/me | Obtener los datos del usuario autenticado. | JWT |

### Health Check

```http
GET /health
```

Permite comprobar el estado del servidor y verificar
la conexión con PostgreSQL.

Respuesta esperada:

```json
{
  "status": "ok",
  "database": "connected"
}
```

### Autenticación y seguridad

El sistema de autenticación utiliza bcrypt para generar
hashes de las contraseñas antes de almacenarlas
en la base de datos.

Cuando un usuario inicia sesión correctamente,
el servidor genera un token JWT con tiempo de expiración.

Para acceder a las rutas protegidas, el cliente debe
enviar el token mediante el encabezado Authorization.

```http
Authorization: Bearer <token>
```

El middleware de autenticación verifica la validez
del token antes de permitir el acceso a los recursos
protegidos.

Las consultas a PostgreSQL utilizan parámetros para
reducir el riesgo de inyección SQL.

## Documentación de la API

La documentación se realiza mediante Swagger
y OpenAPI 3.0.

Entorno local:

http://localhost:3000/api-docs

Entorno de producción:

https://viagem-backend-production.up.railway.app/api-docs

Swagger permite consultar y probar los endpoints
disponibles sin depender del frontend.

## Despliegue

El backend y la base de datos están alojados en Railway
como servicios independientes.

URL pública del backend:

https://viagem-backend-production.up.railway.app

El servicio del backend está vinculado a la rama main
del repositorio de GitHub.

Las variables de entorno de producción se administran
desde Railway.

## Control de versiones

- main: versión de producción.
- develop: integración de funcionalidades.
- feature/*: desarrollo de funcionalidades individuales.

Los cambios se integran mediante Pull Requests,
facilitando la revisión del código y el trabajo
colaborativo.

## Estado del proyecto

### Funcionalidades implementadas — Demo 1

- [x] Configuración del servidor Express.
- [x] Conexión con PostgreSQL.
- [x] Modelo relacional de la base de datos.
- [x] Scripts SQL de creación de tablas.
- [x] Verificación de conexión mediante Health Check.
- [x] Registro de usuarios.
- [x] Inicio de sesión.
- [x] Hashing de contraseñas mediante bcrypt.
- [x] Generación y validación de tokens JWT.
- [x] Protección de rutas mediante middleware.
- [x] Consulta del usuario autenticado.
- [x] Documentación interactiva con Swagger.
- [x] Despliegue del backend en Railway.

### Funcionalidades pendientes

- [ ] Verificación de la integración con el frontend.
- [ ] Creación automática de billeteras.
- [ ] Gestión de balances multidivisa.
- [ ] Consulta de saldos.
- [ ] Depósitos y retiros simulados.
- [ ] Conversión de monedas.
- [ ] Historial de transacciones.
- [ ] Filtros de movimientos.
- [ ] Ampliación de las pruebas automatizadas.
- [ ] Revisión de seguridad de las dependencias.

## Proyecto académico

Proyecto Final — Full Stack Developer — Henry.

