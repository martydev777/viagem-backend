import { describe, it, expect } from "vitest";                   // las herramientas de Vitest
import { hashPassword, comparePassword } from "./password";      // las funciones que vamos a probar

describe("Contraseñas", () => {                                  // agrupa los tests de contraseñas

  it("el hash no es la contraseña original", async () => {       // regla: nunca se guarda en texto plano
    const hash = await hashPassword("viagem123");                // encripta la contraseña
    expect(hash).not.toBe("viagem123");                          // el resultado tiene que ser distinto
  });

  it("acepta la contraseña correcta", async () => {              // regla: la correcta pasa
    const hash = await hashPassword("viagem123");                // encripta la contraseña
    expect(await comparePassword("viagem123", hash)).toBe(true); // comparar con la misma tiene que dar true
  });

  it("rechaza una contraseña incorrecta", async () => {          // regla: la incorrecta no pasa
    const hash = await hashPassword("viagem123");                // encripta la contraseña
    expect(await comparePassword("otra1234", hash)).toBe(false); // comparar con otra tiene que dar false
  });
});