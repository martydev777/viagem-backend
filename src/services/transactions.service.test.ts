import { describe, it, expect, vi, beforeEach } from "vitest";
import pool from "../config/database";
import { deposit } from "./transactions.service";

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

// ==================== PREPARACIÓN ====================

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(pool.connect).mockImplementation(
    async () => clientMock as any
  );
});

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

