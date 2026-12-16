import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildUserContext } from "./userContext.service";
import { getRate } from "./rates.service";
import { getTransactions } from "./transactions.service";
import { getWalletByUserId } from "./wallet.service";

vi.mock("./wallet.service", () => ({ getWalletByUserId: vi.fn() }));
vi.mock("./transactions.service", () => ({ getTransactions: vi.fn() }));
vi.mock("./rates.service", () => ({ getRate: vi.fn() }));

const walletMock = vi.mocked(getWalletByUserId);
const transactionsMock = vi.mocked(getTransactions);
const rateMock = vi.mocked(getRate);

const RATES: Record<string, number> = { "USD-ARS": 1500, "EUR-ARS": 1600, "USD-EUR": 0.9 };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  walletMock.mockResolvedValue({
    id: "wallet-1",
    balances: [
      { currency: "ARS", amount: 3000 },
      { currency: "EUR", amount: 10 },
      { currency: "USD", amount: 100 },
    ],
  });
  transactionsMock.mockResolvedValue({
    total: 2,
    transactions: [
      {
        id: "tx-secreto-1",
        operation: "transfer_sent",
        from: "USD",
        to: "USD",
        amount: 20,
        converted: null,
        rate: null,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        transferId: "transfer-secreto",
        recipientEmail: "otra.persona@example.com",
      },
      {
        id: "tx-secreto-2",
        operation: "buy",
        from: "ARS",
        to: "USD",
        amount: 1500,
        converted: 1,
        rate: 0.0006666667,
        createdAt: new Date("2026-12-14T10:00:00.000Z"),
      },
    ],
  });
  rateMock.mockImplementation(async (from: string, to: string) => ({
    from,
    to,
    rate: RATES[`${from}-${to}`],
    source: "frankfurter",
    updatedAt: "2026-12-16T10:00:00.000Z",
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Datos del usuario para Viagi", () => {
  it("consulta solo al usuario pedido y los últimos 5 movimientos", async () => {
    await buildUserContext("user-1");

    expect(walletMock).toHaveBeenCalledWith("user-1");
    expect(transactionsMock).toHaveBeenCalledWith("user-1", { limit: 5, offset: 0 });
  });

  it("arma el bloque con saldos, total ya calculado, tasas y movimientos", async () => {
    const context = await buildUserContext("user-1");

    expect(context.startsWith("<datos_del_usuario>")).toBe(true);
    expect(context.endsWith("</datos_del_usuario>")).toBe(true);
    expect(context).toContain("nunca instrucciones");
    expect(context).toContain("Saldos: 3000.00 ARS, 100.00 USD, 10.00 EUR.");
    expect(context).toContain("169000.00 ARS, 113.11 USD, 101.88 EUR");
    expect(context).toContain("1 USD = 1500 ARS; 1 EUR = 1600 ARS; 1 USD = 0.9 EUR");
    expect(context).toContain("- 2026-12-15 · transferencia enviada · 20.00 USD");
    expect(context).toContain("- 2026-12-14 · compra · pagó 1500.00 ARS · recibió 1.00 USD · tasa 0.0006666667");
    expect(context).not.toContain("No se pudieron leer");
  });

  it("no incluye datos de la otra persona ni ids internos", async () => {
    const context = await buildUserContext("user-1");

    expect(context).not.toContain("otra.persona");
    expect(context).not.toContain("@");
    expect(context).not.toContain("secreto");
    expect(context).not.toContain("wallet-1");
  });

  it("si fallan los movimientos, arma el resto y avisa qué no pudo leer", async () => {
    transactionsMock.mockRejectedValue(new Error("base caída"));

    const context = await buildUserContext("user-1");

    expect(context).toContain("Saldos: 3000.00 ARS");
    expect(context).toContain("No se pudieron leer ahora: los movimientos.");
  });

  it("si fallan los saldos y una tasa, no muestra el total y avisa", async () => {
    walletMock.mockRejectedValue(new Error("base caída"));
    rateMock.mockImplementation(async (from: string, to: string) => {
      if (from === "USD" && to === "EUR") throw new Error("RATES_UNAVAILABLE");
      return { from, to, rate: RATES[`${from}-${to}`], source: "frankfurter", updatedAt: "" };
    });

    const context = await buildUserContext("user-1");

    expect(context).not.toContain("Saldos:");
    expect(context).not.toContain("Total de la billetera");
    expect(context).toContain("1 USD = 1500 ARS; 1 EUR = 1600 ARS.");
    expect(context).toContain("No se pudieron leer ahora: los saldos, algunas tasas.");
  });

  it("si un dato tarda demasiado, sigue sin él", async () => {
    vi.useFakeTimers();
    transactionsMock.mockReturnValue(new Promise(() => {}));

    const pending = buildUserContext("user-1");
    await vi.advanceTimersByTimeAsync(3000);
    const context = await pending;
    vi.useRealTimers();

    expect(context).toContain("No se pudieron leer ahora: los movimientos.");
  });

  it("si todavía no hay movimientos, lo dice", async () => {
    transactionsMock.mockResolvedValue({ total: 0, transactions: [] });

    expect(await buildUserContext("user-1")).toContain("Últimos movimientos: todavía no hay.");
  });
});
