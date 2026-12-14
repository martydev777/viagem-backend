import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";  // las herramientas de Vitest
import { getRate, getPreview, clearRatesCache } from "./rates.service";     // las funciones que vamos a probar

// ==================== RESPUESTAS FALSAS (MOCKS) ====================

function frankfurterOk(rate: number) {                           // simula que Frankfurter responde
  return { ok: true, json: async () => ({ rate }) };             // con la tasa que le pasemos
}

function exchangeRateApiOk(rate: number) {                       // simula que ExchangeRate-API responde bien
  return { ok: true, json: async () => ({ result: "success", rates: { ARS: rate } }) }; // con la tasa en pesos
}

// ==================== PREPARACIÓN ====================

beforeEach(() => {                                               // antes de cada test
  clearRatesCache();                                             // vacía la caché, así cada test arranca de cero
});

afterEach(() => {                                                // después de cada test
  vi.unstubAllGlobals();                                         // devuelve el fetch real
});

// ==================== TESTS ====================

describe("Vista previa", () => {                                 // agrupa los tests de la vista previa

  it("calcula monto × tasa", async () => {                       // regla: el resultado es monto × tasa
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(frankfurterOk(1500))); // Frankfurter responde 1500

    const preview = await getPreview("USD", "ARS", 100);         // pide la vista previa de 100 USD

    expect(preview.converted).toBe(150000);                      // tiene que dar 100 × 1500 = 150.000
  });

  it("redondea a 2 decimales", async () => {                     // regla: el resultado tiene 2 decimales
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(frankfurterOk(0.9093))); // una tasa con muchos decimales

    const preview = await getPreview("USD", "EUR", 10);          // 10 × 0,9093 = 9,093

    expect(preview.converted).toBe(9.09);                        // tiene que quedar 9,09
  });
});

describe("Tasas", () => {                                        // agrupa los tests de las tasas

  it("usa la API de respaldo si Frankfurter falla", async () => { // regla: el respaldo funciona
    const fetchMock = vi.fn()                                    // un fetch falso que responde distinto cada vez
      .mockRejectedValueOnce(new Error("Frankfurter caída"))     // la primera llamada (Frankfurter) falla
      .mockResolvedValueOnce(exchangeRateApiOk(1490));           // la segunda (ExchangeRate-API) responde 1490
    vi.stubGlobal("fetch", fetchMock);                           // reemplaza el fetch real por el falso

    const result = await getRate("USD", "ARS");                  // pide la tasa

    expect(result.rate).toBe(1490);                              // tiene que usar la tasa del respaldo
    expect(result.source).toBe("exchangerate-api");              // y decir que vino de ahí
  });

  it("descarta una tasa inválida y usa el respaldo", async () => { // regla: una tasa negativa no se acepta
    const fetchMock = vi.fn()                                    // un fetch falso
      .mockResolvedValueOnce(frankfurterOk(-5))                  // Frankfurter devuelve una tasa negativa
      .mockResolvedValueOnce(exchangeRateApiOk(1490));           // el respaldo devuelve una válida
    vi.stubGlobal("fetch", fetchMock);                           // reemplaza el fetch real

    const result = await getRate("USD", "ARS");                  // pide la tasa

    expect(result.rate).toBe(1490);                              // tiene que usar la del respaldo
  });

  it("usa la caché y no vuelve a llamar a la API", async () => { // regla: la caché evita llamadas repetidas
    const fetchMock = vi.fn().mockResolvedValue(frankfurterOk(1500)); // Frankfurter responde 1500
    vi.stubGlobal("fetch", fetchMock);                           // reemplaza el fetch real

    await getRate("USD", "ARS");                                 // primera vez: llama a Frankfurter
    await getRate("USD", "ARS");                                 // segunda vez: tiene que usar la caché

    expect(fetchMock).toHaveBeenCalledTimes(1);                  // fetch se tuvo que llamar una sola vez
  });

  it("avisa si fallan las dos APIs y no hay caché", async () => { // regla: error claro si no hay tasa
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sin conexión"))); // las dos fallan

    await expect(getRate("USD", "ARS")).rejects.toThrow("RATES_UNAVAILABLE"); // tiene que avisar el error
  });
});