import { describe, it, expect, vi, beforeEach } from "vitest";
import pool from "../config/database";
import { deposit, exchange } from "./transactions.service";
import { getRate } from "./rates.service";

// ==================== MOCKS ====================

// Simular la base de datos sin establecer conexiones reales.
vi.mock("../config/database", () => ({
  default: {
    connect: vi.fn(),
    query: vi.fn(),
  },
}));

// Evitar llamadas reales a proveedores de tasas.
vi.mock("./rates.service", () => ({
  getRate: vi.fn(),
}));

const queryMock = vi.fn();
const releaseMock = vi.fn();

const clientMock = {
  query: queryMock,
  release: releaseMock,
};

const USER_ID = "user-test-1";
const WALLET_ID = "wallet-test-1";
const TRANSACTION_ID = "transaction-test-1";
const CREATED_AT = new Date("2026-12-10T12:00:00.000Z");
const UPDATED_AT = "2026-12-10T12:00:00.000Z";

// ==================== PREPARACIÓN ====================

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(pool.connect).mockImplementation(
    async () => clientMock as any
  );
});

// ==================== FUNCIONES AUXILIARES ====================

// Simular una respuesta del servicio de tasas.
function mockRate(from: string, to: string, rate: number) {
  vi.mocked(getRate).mockResolvedValue({
    from,
    to,
    rate,
    source: "frankfurter",
    updatedAt: UPDATED_AT,
  });
}

// Simular una conversión exitosa en PostgreSQL.
function mockSuccessfulExchange(
  from: string,
  to: string,
  amount: string,
  converted: string,
  rate: string,
  originBalance: string,
  destinationBalance: string
) {
  queryMock
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({
      rows: [{ id: WALLET_ID }],
    })
    .mockResolvedValueOnce({
      rows: [
        {
          currency: from,
          amount: originBalance,
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        {
          currency: to,
          amount: destinationBalance,
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        {
          id: TRANSACTION_ID,
          amount,
          converted_amount: converted,
          exchange_rate: rate,
          created_at: CREATED_AT,
        },
      ],
    })
    .mockResolvedValueOnce({});
}

// ==================== DEPÓSITOS ====================

describe("Depósitos", () => {
  it("actualiza el saldo y registra un depósito correctamente", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: WALLET_ID }],
      })
      .mockResolvedValueOnce({
        rows: [{ currency: "USD", amount: "1200.00" }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: TRANSACTION_ID,
            amount: "200.00",
            created_at: CREATED_AT,
          },
        ],
      })
      .mockResolvedValueOnce({});

    const result = await deposit(USER_ID, "USD", "200.00");

    expect(result).toEqual({
      transaction: {
        id: TRANSACTION_ID,
        operation: "deposit",
        from: null,
        to: "USD",
        amount: 200,
        converted: 200,
        rate: null,
        createdAt: CREATED_AT,
      },
      balance: {
        currency: "USD",
        amount: 1200,
      },
    });

    expect(queryMock).toHaveBeenCalledTimes(5);

    expect(queryMock).toHaveBeenNthCalledWith(1, "BEGIN");

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("FOR NO KEY UPDATE"),
      [USER_ID]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("UPDATE balances"),
      ["200.00", WALLET_ID, "USD"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("INSERT INTO transactions"),
      [WALLET_ID, "USD", "200.00"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(5, "COMMIT");

    expect(queryMock).not.toHaveBeenCalledWith("ROLLBACK");

    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("rechaza el depósito si la billetera no existe", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      deposit(USER_ID, "USD", "200.00")
    ).rejects.toThrow("WALLET_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(3);
    expect(queryMock).toHaveBeenCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("rechaza el depósito si no existe el saldo de la moneda", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: WALLET_ID }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      deposit(USER_ID, "EUR", "200.00")
    ).rejects.toThrow("BALANCE_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(4);
    expect(queryMock).toHaveBeenCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("ejecuta rollback si falla el registro del movimiento", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: WALLET_ID }],
      })
      .mockResolvedValueOnce({
        rows: [{ currency: "USD", amount: "1200.00" }],
      })
      .mockRejectedValueOnce(
        new Error("Error al registrar el movimiento")
      )
      .mockResolvedValueOnce({});

    await expect(
      deposit(USER_ID, "USD", "200.00")
    ).rejects.toThrow("Error al registrar el movimiento");

    expect(queryMock).toHaveBeenCalledTimes(5);
    expect(queryMock).toHaveBeenLastCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("libera la conexión si falla una consulta SQL", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("Error de PostgreSQL"))
      .mockResolvedValueOnce({});

    await expect(
      deposit(USER_ID, "USD", "200.00")
    ).rejects.toThrow("Error de PostgreSQL");

    expect(queryMock).toHaveBeenCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("propaga el error si no puede obtener una conexión", async () => {
    vi.mocked(pool.connect).mockRejectedValueOnce(
      new Error("Base de datos no disponible")
    );

    await expect(
      deposit(USER_ID, "USD", "200.00")
    ).rejects.toThrow("Base de datos no disponible");

    expect(queryMock).not.toHaveBeenCalled();
    expect(releaseMock).not.toHaveBeenCalled();
  });
});

// ==================== CONVERSIONES ====================

describe("Conversiones de divisas", () => {
  it("realiza una compra de dólares correctamente", async () => {
    mockRate("ARS", "USD", 0.001);

    mockSuccessfulExchange(
      "ARS",
      "USD",
      "100000.00",
      "100.00",
      "0.0010000000",
      "50000.00",
      "1100.00"
    );

    const result = await exchange(
      USER_ID,
      "ARS",
      "USD",
      "100000.00",
      "0.001"
    );

    expect(result).toEqual({
      transaction: {
        id: TRANSACTION_ID,
        operation: "buy",
        from: "ARS",
        to: "USD",
        amount: 100000,
        converted: 100,
        rate: 0.001,
        createdAt: CREATED_AT,
      },
      balances: [
        { currency: "ARS", amount: 50000 },
        { currency: "USD", amount: 1100 },
      ],
    });

    expect(getRate).toHaveBeenCalledWith("ARS", "USD");

    expect(queryMock).toHaveBeenNthCalledWith(1, "BEGIN");

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("FOR NO KEY UPDATE"),
      [USER_ID]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("AND amount >= $1::numeric"),
      ["100000.00", WALLET_ID, "ARS"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("UPDATE balances"),
      ["100.00", WALLET_ID, "USD"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining("INSERT INTO transactions"),
      [
        WALLET_ID,
        "ARS",
        "USD",
        "100000.00",
        "100.00",
        "0.0010000000",
      ]
    );

    expect(queryMock).toHaveBeenNthCalledWith(6, "COMMIT");
    expect(queryMock).toHaveBeenCalledTimes(6);
    expect(queryMock).not.toHaveBeenCalledWith("ROLLBACK");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("realiza una venta de dólares correctamente", async () => {
    mockRate("USD", "ARS", 1500);

    mockSuccessfulExchange(
      "USD",
      "ARS",
      "100.00",
      "150000.00",
      "1500.0000000000",
      "900.00",
      "150000.00"
    );

    const result = await exchange(
      USER_ID,
      "USD",
      "ARS",
      "100.00",
      "1500"
    );

    expect(result.transaction.operation).toBe("sell");
    expect(result.transaction.amount).toBe(100);
    expect(result.transaction.converted).toBe(150000);

    expect(result.balances).toEqual([
      { currency: "USD", amount: 900 },
      { currency: "ARS", amount: 150000 },
    ]);

    expect(queryMock).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("AND amount >= $1::numeric"),
      ["100.00", WALLET_ID, "USD"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("UPDATE balances"),
      ["150000.00", WALLET_ID, "ARS"]
    );

    expect(queryMock).toHaveBeenCalledWith("COMMIT");
    expect(queryMock).not.toHaveBeenCalledWith("ROLLBACK");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("realiza un intercambio de USD a EUR con redondeo correcto", async () => {
    mockRate("USD", "EUR", 0.92048);

    mockSuccessfulExchange(
      "USD",
      "EUR",
      "100.00",
      "92.05",
      "0.9204800000",
      "900.00",
      "92.05"
    );

    const result = await exchange(
      USER_ID,
      "USD",
      "EUR",
      "100.00",
      "0.92048"
    );

    expect(result.transaction.operation).toBe("swap");
    expect(result.transaction.converted).toBe(92.05);
    expect(result.transaction.rate).toBe(0.92048);

    expect(queryMock).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("UPDATE balances"),
      ["92.05", WALLET_ID, "EUR"]
    );

    expect(queryMock).toHaveBeenCalledWith("COMMIT");
    expect(queryMock).not.toHaveBeenCalledWith("ROLLBACK");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("rechaza la operación si cambió la tasa de cambio", async () => {
    mockRate("USD", "EUR", 0.92);

    await expect(
      exchange(
        USER_ID,
        "USD",
        "EUR",
        "100.00",
        "0.90"
      )
    ).rejects.toMatchObject({
      message: "RATE_CHANGED",
      preview: {
        from: "USD",
        to: "EUR",
        rate: 0.92,
        source: "frankfurter",
        updatedAt: UPDATED_AT,
        amount: 100,
        converted: 92,
      },
    });

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rechaza la conversión si el saldo es insuficiente", async () => {
    mockRate("USD", "EUR", 0.92);

    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: WALLET_ID }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      exchange(
        USER_ID,
        "USD",
        "EUR",
        "5000.00",
        "0.92"
      )
    ).rejects.toThrow("INSUFFICIENT_FUNDS");

    expect(queryMock).toHaveBeenCalledTimes(4);
    expect(queryMock).toHaveBeenLastCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("rechaza una conversión cuyo resultado redondeado es cero", async () => {
    mockRate("ARS", "USD", 0.001);

    await expect(
      exchange(
        USER_ID,
        "ARS",
        "USD",
        "0.01",
        "0.001"
      )
    ).rejects.toThrow("INVALID_CONVERTED_AMOUNT");

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rechaza la conversión si la billetera no existe", async () => {
    mockRate("USD", "EUR", 0.92);

    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      exchange(
        USER_ID,
        "USD",
        "EUR",
        "100.00",
        "0.92"
      )
    ).rejects.toThrow("WALLET_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(3);
    expect(queryMock).toHaveBeenLastCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("no modifica los saldos si las APIs de tasas fallan", async () => {
    vi.mocked(getRate).mockRejectedValueOnce(
      new Error("RATES_UNAVAILABLE")
    );

    await expect(
      exchange(
        USER_ID,
        "USD",
        "EUR",
        "100.00",
        "0.92"
      )
    ).rejects.toThrow("RATES_UNAVAILABLE");

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("ejecuta rollback si no puede acreditar la moneda de destino", async () => {
    mockRate("USD", "EUR", 0.92);

    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: WALLET_ID }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            currency: "USD",
            amount: "900.00",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      exchange(
        USER_ID,
        "USD",
        "EUR",
        "100.00",
        "0.92"
      )
    ).rejects.toThrow("BALANCE_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(5);
    expect(queryMock).toHaveBeenLastCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("ejecuta rollback si falla el registro de la conversión", async () => {
    mockRate("USD", "EUR", 0.92);

    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: WALLET_ID }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            currency: "USD",
            amount: "900.00",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            currency: "EUR",
            amount: "92.00",
          },
        ],
      })
      .mockRejectedValueOnce(
        new Error("Error al registrar la conversión")
      )
      .mockResolvedValueOnce({});

    await expect(
      exchange(
        USER_ID,
        "USD",
        "EUR",
        "100.00",
        "0.92"
      )
    ).rejects.toThrow("Error al registrar la conversión");

    expect(queryMock).toHaveBeenCalledTimes(6);
    expect(queryMock).toHaveBeenLastCalledWith("ROLLBACK");
    expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });
});

