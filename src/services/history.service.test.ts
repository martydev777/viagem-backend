import { describe, it, expect, vi, beforeEach } from "vitest";
import pool from "../config/database";
import { getTransactions } from "./transactions.service";

// ==================== MOCKS ====================

vi.mock("../config/database", () => ({
  default: {
    connect: vi.fn(),
    query: vi.fn(),
  },
}));

vi.mock("./rates.service", () => ({
  getRate: vi.fn(),
}));

const queryMock = vi.mocked(pool.query);

// ==================== DATOS DE PRUEBA ====================

const USER_ID = "user-test-1";
const TRANSFER_ID = "transfer-test-1";
const CREATED_AT = new Date("2026-12-10T12:00:00.000Z");

const DEFAULT_FILTERS = {
  limit: 20,
  offset: 0,
};

const depositRow = {
  id: "deposit-test-1",
  type: "deposit",
  operation: "deposit",
  from_currency: "USD",
  to_currency: null,
  amount: "1000.00",
  converted_amount: null,
  exchange_rate: null,
  created_at: CREATED_AT,
  transfer_id: null,
  counterparty_email: null,
};

const exchangeRow = {
  id: "exchange-test-1",
  type: "exchange",
  operation: "swap",
  from_currency: "USD",
  to_currency: "EUR",
  amount: "100.00",
  converted_amount: "92.05",
  exchange_rate: "0.9204800000",
  created_at: CREATED_AT,
  transfer_id: null,
  counterparty_email: null,
};

const transferSentRow = {
  id: "transfer-sent-test-1",
  type: "transfer_sent",
  operation: "transfer_sent",
  from_currency: "USD",
  to_currency: null,
  amount: "50.00",
  converted_amount: null,
  exchange_rate: null,
  created_at: CREATED_AT,
  transfer_id: TRANSFER_ID,
  counterparty_email: "destinatario@example.com",
};

const transferReceivedRow = {
  id: "transfer-received-test-1",
  type: "transfer_received",
  operation: "transfer_received",
  from_currency: "EUR",
  to_currency: null,
  amount: "75.00",
  converted_amount: null,
  exchange_rate: null,
  created_at: CREATED_AT,
  transfer_id: TRANSFER_ID,
  counterparty_email: "remitente@example.com",
};

// ==================== PREPARACIÓN ====================

beforeEach(() => {
  vi.resetAllMocks();
});

// ==================== FUNCIONES AUXILIARES ====================

// Simular el conteo y la consulta paginada del historial.
function mockHistory(
  rows: Record<string, unknown>[],
  total: number = rows.length
) {
  queryMock
    .mockResolvedValueOnce({
      rows: [{ total: String(total) }],
      rowCount: 1,
      command: "SELECT",
      oid: 0,
      fields: [],
    } as any)
    .mockResolvedValueOnce({
      rows,
      rowCount: rows.length,
      command: "SELECT",
      oid: 0,
      fields: [],
    } as any);
}

// ==================== HISTORIAL ====================

describe("Historial de transacciones", () => {
  it("devuelve el historial completo del usuario", async () => {
    mockHistory([
      depositRow,
      exchangeRow,
      transferSentRow,
      transferReceivedRow,
    ]);

    const result = await getTransactions(
      USER_ID,
      DEFAULT_FILTERS
    );

    expect(result.total).toBe(4);
    expect(result.transactions).toHaveLength(4);

    expect(
      result.transactions.map(
        (transaction) => transaction.operation
      )
    ).toEqual([
      "deposit",
      "swap",
      "transfer_sent",
      "transfer_received",
    ]);

    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it("devuelve un historial vacío cuando no existen movimientos", async () => {
    mockHistory([], 0);

    const result = await getTransactions(
      USER_ID,
      DEFAULT_FILTERS
    );

    expect(result).toEqual({
      transactions: [],
      total: 0,
    });
  });

  it("aplica correctamente el filtro por operación", async () => {
    mockHistory([depositRow]);

    const result = await getTransactions(USER_ID, {
      operation: "deposit",
      limit: 20,
      offset: 0,
    });

    expect(result.total).toBe(1);
    expect(result.transactions[0].operation).toBe(
      "deposit"
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("= $2"),
      [USER_ID, "deposit"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("= $2"),
      [USER_ID, "deposit", 20, 0]
    );
  });

  it("aplica el filtro por moneda de origen o destino", async () => {
    mockHistory([exchangeRow]);

    const result = await getTransactions(USER_ID, {
      currency: "EUR",
      limit: 20,
      offset: 0,
    });

    expect(result.total).toBe(1);
    expect(result.transactions[0].to).toBe("EUR");

    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("t.from_currency = $2"),
      [USER_ID, "EUR"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("OR t.to_currency = $2"),
      [USER_ID, "EUR", 20, 0]
    );
  });

  it("combina los filtros por operación y moneda", async () => {
    mockHistory([exchangeRow]);

    const result = await getTransactions(USER_ID, {
      operation: "swap",
      currency: "EUR",
      limit: 20,
      offset: 0,
    });

    expect(result.total).toBe(1);
    expect(result.transactions[0].operation).toBe("swap");

    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("t.from_currency = $3"),
      [USER_ID, "swap", "EUR"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("LIMIT $4"),
      [USER_ID, "swap", "EUR", 20, 0]
    );
  });

  it("aplica correctamente la paginación y conserva el total", async () => {
    mockHistory([depositRow, exchangeRow], 10);

    const result = await getTransactions(USER_ID, {
      limit: 2,
      offset: 4,
    });

    expect(result.total).toBe(10);
    expect(result.transactions).toHaveLength(2);

    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("COUNT(*)"),
      [USER_ID]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("LIMIT $2"),
      [USER_ID, 2, 4]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("OFFSET $3"),
      [USER_ID, 2, 4]
    );
  });

  it("solicita los movimientos más recientes primero", async () => {
    mockHistory([depositRow, exchangeRow]);

    await getTransactions(USER_ID, DEFAULT_FILTERS);

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(
        "ORDER BY t.created_at DESC, t.id DESC"
      ),
      [USER_ID, 20, 0]
    );
  });

  it("adapta los depósitos al contrato de la API", async () => {
    mockHistory([depositRow]);

    const result = await getTransactions(
      USER_ID,
      DEFAULT_FILTERS
    );

    expect(result.transactions[0]).toEqual({
      id: "deposit-test-1",
      operation: "deposit",
      from: null,
      to: "USD",
      amount: 1000,
      converted: 1000,
      rate: null,
      createdAt: CREATED_AT,
    });
  });

  it("adapta las conversiones y devuelve importes numéricos", async () => {
    mockHistory([exchangeRow]);

    const result = await getTransactions(
      USER_ID,
      DEFAULT_FILTERS
    );

    expect(result.transactions[0]).toEqual({
      id: "exchange-test-1",
      operation: "swap",
      from: "USD",
      to: "EUR",
      amount: 100,
      converted: 92.05,
      rate: 0.92048,
      createdAt: CREATED_AT,
    });

    expect(
      typeof result.transactions[0].amount
    ).toBe("number");

    expect(
      typeof result.transactions[0].converted
    ).toBe("number");

    expect(
      typeof result.transactions[0].rate
    ).toBe("number");
  });

  it("incluye el destinatario en las transferencias enviadas", async () => {
    mockHistory([transferSentRow]);

    const result = await getTransactions(
      USER_ID,
      DEFAULT_FILTERS
    );

    expect(result.transactions[0]).toEqual({
      id: "transfer-sent-test-1",
      operation: "transfer_sent",
      from: "USD",
      to: "USD",
      amount: 50,
      converted: null,
      rate: null,
      createdAt: CREATED_AT,
      transferId: TRANSFER_ID,
      recipientEmail: "destinatario@example.com",
    });

    expect(result.transactions[0]).not.toHaveProperty(
      "senderEmail"
    );
  });

  it("incluye el remitente en las transferencias recibidas", async () => {
    mockHistory([transferReceivedRow]);

    const result = await getTransactions(
      USER_ID,
      DEFAULT_FILTERS
    );

    expect(result.transactions[0]).toEqual({
      id: "transfer-received-test-1",
      operation: "transfer_received",
      from: "EUR",
      to: "EUR",
      amount: 75,
      converted: null,
      rate: null,
      createdAt: CREATED_AT,
      transferId: TRANSFER_ID,
      senderEmail: "remitente@example.com",
    });

    expect(result.transactions[0]).not.toHaveProperty(
      "recipientEmail"
    );
  });

  it("restringe ambas consultas al usuario autenticado", async () => {
    mockHistory([depositRow]);

    await getTransactions(USER_ID, DEFAULT_FILTERS);

    expect(queryMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining("w.user_id = $1"),
      [USER_ID]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("w.user_id = $1"),
      [USER_ID, 20, 0]
    );

    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("propaga correctamente los errores de la base de datos", async () => {
    queryMock.mockRejectedValueOnce(
      new Error("Base de datos no disponible")
    );

    await expect(
      getTransactions(USER_ID, DEFAULT_FILTERS)
    ).rejects.toThrow("Base de datos no disponible");

    expect(queryMock).toHaveBeenCalledTimes(1);
  });
});

