import { describe, it, expect, vi, beforeEach } from "vitest";
import pool from "../config/database";
import { transfer } from "./transactions.service";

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

const queryMock = vi.fn();
const releaseMock = vi.fn();

const clientMock = {
  query: queryMock,
  release: releaseMock,
};

// ==================== DATOS DE PRUEBA ====================

const USER_ID = "user-test-1";
const RECIPIENT_ID = "user-test-2";

const SENDER_WALLET_ID = "wallet-test-1";
const RECIPIENT_WALLET_ID = "wallet-test-2";

const RECIPIENT_EMAIL = "destinatario@example.com";

const TRANSACTION_ID = "transaction-test-1";
const CREATED_AT = new Date("2026-12-10T12:00:00.000Z");

// ==================== PREPARACIÓN ====================

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(pool.connect).mockImplementation(
    async () => clientMock as any
  );
});

// ==================== FUNCIONES AUXILIARES ====================

// Simular el inicio de una transferencia.
function mockRecipient() {
  queryMock
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({
      rows: [
        {
          id: RECIPIENT_ID,
          email: RECIPIENT_EMAIL,
        },
      ],
    });
}

// Simular la existencia de ambas billeteras.
function mockWallets() {
  queryMock.mockResolvedValueOnce({
    rows: [
      {
        id: SENDER_WALLET_ID,
        user_id: USER_ID,
      },
      {
        id: RECIPIENT_WALLET_ID,
        user_id: RECIPIENT_ID,
      },
    ],
  });
}

// Simular el débito al remitente.
function mockDebit() {
  queryMock.mockResolvedValueOnce({
    rows: [
      {
        currency: "USD",
        amount: "900.00",
      },
    ],
  });
}

// Simular la acreditación al destinatario.
function mockCredit() {
  queryMock.mockResolvedValueOnce({
    rows: [
      {
        currency: "USD",
        amount: "1100.00",
      },
    ],
  });
}

// Simular el registro del movimiento enviado.
function mockSentTransaction() {
  queryMock.mockResolvedValueOnce({
    rows: [
      {
        id: TRANSACTION_ID,
        amount: "100.00",
        created_at: CREATED_AT,
      },
    ],
  });
}

// Simular una transferencia completa.
function mockSuccessfulTransfer() {
  mockRecipient();
  mockWallets();
  mockDebit();
  mockCredit();
  mockSentTransaction();

  queryMock
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({});
}

// Comprobar que una operación fallida solicita rollback.
function expectRollback() {
  expect(queryMock).toHaveBeenLastCalledWith("ROLLBACK");
  expect(queryMock).not.toHaveBeenCalledWith("COMMIT");
  expect(releaseMock).toHaveBeenCalledTimes(1);
}

// ==================== TRANSFERENCIAS ====================

describe("Transferencias entre usuarios", () => {
  it("realiza una transferencia correctamente", async () => {
    mockSuccessfulTransfer();

    const result = await transfer(
      USER_ID,
      RECIPIENT_EMAIL,
      "USD",
      "100.00"
    );

    expect(result).toEqual({
      transaction: {
        id: TRANSACTION_ID,
        transferId: expect.any(String),
        operation: "transfer_sent",
        recipientEmail: RECIPIENT_EMAIL,
        from: "USD",
        to: "USD",
        amount: 100,
        converted: null,
        rate: null,
        createdAt: CREATED_AT,
      },
      balance: {
        currency: "USD",
        amount: 900,
      },
    });

    expect(queryMock).toHaveBeenNthCalledWith(1, "BEGIN");

    expect(queryMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining("FROM users"),
      [RECIPIENT_EMAIL]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining("FOR NO KEY UPDATE"),
      [USER_ID, RECIPIENT_ID]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining("AND amount >= $1::numeric"),
      ["100.00", SENDER_WALLET_ID, "USD"]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      5,
      expect.stringContaining("UPDATE balances"),
      ["100.00", RECIPIENT_WALLET_ID, "USD"]
    );

    expect(queryMock).toHaveBeenCalledTimes(8);
    expect(queryMock).toHaveBeenLastCalledWith("COMMIT");
    expect(queryMock).not.toHaveBeenCalledWith("ROLLBACK");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("registra un movimiento enviado y otro recibido", async () => {
    mockSuccessfulTransfer();

    const result = await transfer(
      USER_ID,
      RECIPIENT_EMAIL,
      "USD",
      "100.00"
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      6,
      expect.stringContaining("'transfer_sent'"),
      [
        SENDER_WALLET_ID,
        "USD",
        "100.00",
        RECIPIENT_WALLET_ID,
        result.transaction.transferId,
      ]
    );

    expect(queryMock).toHaveBeenNthCalledWith(
      7,
      expect.stringContaining("'transfer_received'"),
      [
        RECIPIENT_WALLET_ID,
        "USD",
        "100.00",
        SENDER_WALLET_ID,
        result.transaction.transferId,
      ]
    );

    expect(queryMock).toHaveBeenLastCalledWith("COMMIT");
  });

  it("utiliza el mismo transferId en ambos movimientos", async () => {
    mockSuccessfulTransfer();

    const result = await transfer(
      USER_ID,
      RECIPIENT_EMAIL,
      "USD",
      "100.00"
    );

    const sentParameters = queryMock.mock.calls[5][1];
    const receivedParameters = queryMock.mock.calls[6][1];

    expect(sentParameters[4]).toBe(receivedParameters[4]);

    expect(sentParameters[4]).toBe(
      result.transaction.transferId
    );

    expect(result.transaction.transferId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
  });

  it("rechaza la transferencia si el destinatario no existe", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        "inexistente@example.com",
        "USD",
        "100.00"
      )
    ).rejects.toThrow("RECIPIENT_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(3);
    expectRollback();
  });

  it("impide realizar una transferencia a uno mismo", async () => {
    queryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [
          {
            id: USER_ID,
            email: "usuario@example.com",
          },
        ],
      })
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        "usuario@example.com",
        "USD",
        "100.00"
      )
    ).rejects.toThrow("SELF_TRANSFER");

    expect(queryMock).toHaveBeenCalledTimes(3);
    expectRollback();
  });

  it("rechaza la transferencia si el saldo es insuficiente", async () => {
    mockRecipient();
    mockWallets();

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "5000.00"
      )
    ).rejects.toThrow("INSUFFICIENT_FUNDS");

    expect(queryMock).toHaveBeenCalledTimes(5);
    expectRollback();
  });

  it("rechaza monedas no admitidas", async () => {
    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "GBP",
        "100.00"
      )
    ).rejects.toThrow("INVALID_CURRENCY");

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rechaza importes negativos", async () => {
    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "-100.00"
      )
    ).rejects.toThrow("INVALID_AMOUNT");

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rechaza importes iguales a cero", async () => {
    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "0.00"
      )
    ).rejects.toThrow("INVALID_AMOUNT");

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rechaza importes con más de dos decimales", async () => {
    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "100.123"
      )
    ).rejects.toThrow("INVALID_AMOUNT");

    expect(pool.connect).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rechaza la transferencia si no existe la billetera del remitente", async () => {
    mockRecipient();

    queryMock
      .mockResolvedValueOnce({
        rows: [
          {
            id: RECIPIENT_WALLET_ID,
            user_id: RECIPIENT_ID,
          },
        ],
      })
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "100.00"
      )
    ).rejects.toThrow("WALLET_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(4);
    expectRollback();
  });

  it("rechaza la transferencia si no existe la billetera del destinatario", async () => {
    mockRecipient();

    queryMock
      .mockResolvedValueOnce({
        rows: [
          {
            id: SENDER_WALLET_ID,
            user_id: USER_ID,
          },
        ],
      })
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "100.00"
      )
    ).rejects.toThrow("RECIPIENT_WALLET_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(4);
    expectRollback();
  });

  it("ejecuta rollback si no existe el saldo del destinatario", async () => {
    mockRecipient();
    mockWallets();
    mockDebit();

    queryMock
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "100.00"
      )
    ).rejects.toThrow("RECIPIENT_BALANCE_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledTimes(6);
    expectRollback();
  });

  it("ejecuta rollback si falla el registro del movimiento enviado", async () => {
    mockRecipient();
    mockWallets();
    mockDebit();
    mockCredit();

    queryMock
      .mockRejectedValueOnce(
        new Error("Error al registrar el movimiento enviado")
      )
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "100.00"
      )
    ).rejects.toThrow(
      "Error al registrar el movimiento enviado"
    );

    expect(queryMock).toHaveBeenCalledTimes(7);
    expectRollback();
  });

  it("ejecuta rollback si falla el registro del movimiento recibido", async () => {
    mockRecipient();
    mockWallets();
    mockDebit();
    mockCredit();
    mockSentTransaction();

    queryMock
      .mockRejectedValueOnce(
        new Error("Error al registrar el movimiento recibido")
      )
      .mockResolvedValueOnce({});

    await expect(
      transfer(
        USER_ID,
        RECIPIENT_EMAIL,
        "USD",
        "100.00"
      )
    ).rejects.toThrow(
      "Error al registrar el movimiento recibido"
    );

    expect(queryMock).toHaveBeenCalledTimes(8);
    expectRollback();
  });
});

