// ==================== SEGURIDAD DEL ENTORNO ====================

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error(
    "TEST_DATABASE_URL no está configurada. " +
    "No se pueden ejecutar las pruebas de integración."
  );
}

const databaseUrl = new URL(testDatabaseUrl);

// Validar el protocolo.
const allowedProtocols = [
  "postgresql:",
  "postgres:",
];

if (!allowedProtocols.includes(databaseUrl.protocol)) {
  throw new Error(
    "El protocolo de conexión no es válido."
  );
}

// Permitir únicamente conexiones locales.
const allowedHosts = [
  "127.0.0.1",
  "localhost",
];

if (!allowedHosts.includes(databaseUrl.hostname)) {
  throw new Error(
    "Las pruebas de integración solo pueden ejecutarse " +
    "contra PostgreSQL local."
  );
}

// Validar el puerto.
if (databaseUrl.port !== "5432") {
  throw new Error(
    "El puerto de PostgreSQL de pruebas debe ser 5432."
  );
}

// Validar el nombre de la base de datos.
if (
  databaseUrl.pathname !== "/viagem_integration_test"
) {
  throw new Error(
    "La base de datos debe ser viagem_integration_test."
  );
}

// Impedir parámetros adicionales.
if (databaseUrl.search || databaseUrl.hash) {
  throw new Error(
    "La URL de integración no admite parámetros adicionales."
  );
}

// ==================== CONFIGURACIÓN ====================

process.env.NODE_ENV = "test";

process.env.DATABASE_URL = testDatabaseUrl;

process.env.JWT_SECRET =
  "viagem-integration-test-secret";

process.env.JWT_EXPIRES_IN = "1h";

console.log(
  "[Integración] Entorno local de pruebas configurado."
);

export {};

