import { describe, it, expect, beforeAll } from "vitest";        // las herramientas de Vitest

beforeAll(() => {                                                // antes de todos los tests
  process.env.JWT_SECRET = "clave-secreta-de-prueba";            // una clave falsa, para no usar la real
  process.env.JWT_EXPIRES_IN = "1h";                             // el token dura 1 hora
});

describe("Tokens", () => {                                       // agrupa los tests de tokens

  it("un token creado se verifica y devuelve el mismo id", async () => { // regla: el token guarda el id
    const { generateToken, verifyToken } = await import("./jwt"); // trae las funciones (después de cargar la clave)
    const token = generateToken("usuario-123");                  // crea un token para el id "usuario-123"
    const payload = verifyToken(token);                          // lo verifica
    expect(payload.userId).toBe("usuario-123");                  // tiene que devolver el mismo id
  });

  it("rechaza un token modificado", async () => {                // regla: un token falso no pasa
    const { generateToken, verifyToken } = await import("./jwt"); // trae las funciones
    const token = generateToken("usuario-123");                  // crea un token válido
    const tokenFalso = token.slice(0, -2) + "xx";                // le cambia las últimas letras (la firma)
    expect(() => verifyToken(tokenFalso)).toThrow();             // verificarlo tiene que dar error
  });
});