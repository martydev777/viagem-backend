import { describe, it, expect } from "vitest";
import { calculateConversion } from "./currency.utils";

describe("calculateConversion", () => {
  it("convierte USD a EUR correctamente", () => {
    expect(calculateConversion("100.00", 0.92048))
      .toBe("92.05");
  });

  it("convierte USD a ARS correctamente", () => {
    expect(calculateConversion("100.00", 1621.98))
      .toBe("162198.00");
  });

  it("convierte ARS a USD correctamente", () => {
    expect(calculateConversion("50000.00", 0.00061653))
      .toBe("30.83");
  });

  it("aplica el redondeo half-up correctamente", () => {
    expect(calculateConversion("1.00", 0.925))
      .toBe("0.93");
  });

  it("redondea hacia abajo cuando corresponde", () => {
    expect(calculateConversion("1.00", 0.924))
      .toBe("0.92");
  });

  it("acepta importes sin decimales", () => {
    expect(calculateConversion("100", 0.92048))
      .toBe("92.05");
  });

  it("acepta importes con un decimal", () => {
    expect(calculateConversion("10.5", 2))
      .toBe("21.00");
  });

  it("mantiene dos decimales en el resultado", () => {
    expect(calculateConversion("100.00", 1))
      .toBe("100.00");
  });

  it("redondea a cero los importes demasiado pequeños", () => {
    expect(calculateConversion("0.01", 0.001))
      .toBe("0.00");
  });
});

