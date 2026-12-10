import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import type { Response } from "express";
import type { AuthRequest } from "../middlewares/auth.middleware";

import {
  createDeposit,
  createExchange,
  createTransfer,
  listTransactions,
} from "./transactions.controller";

import {
  deposit,
  exchange,
  transfer,
  getTransactions,
} from "../services/transactions.service";

// ==================== MOCKS ====================

vi.mock("../services/transactions.service", () => ({
  deposit: vi.fn(),
  exchange: vi.fn(),
  transfer: vi.fn(),
  getTransactions: vi.fn(),
}));

const depositMock = vi.mocked(deposit);
const exchangeMock = vi.mocked(exchange);
const transferMock = vi.mocked(transfer);
const historyMock = vi.mocked(getTransactions);

// ==================== DATOS DE PRUEBA ====================

const USER_ID = "user-test-1";
const CREATED_AT = new Date("2026-12-10T12:00:00.000Z");

const validDeposit = {
  currency: "USD",
  amount: 100,
};

const validExchange = {
  from: "USD",
  to: "EUR",
  amount: 100,
  rate: 0.92,
};

const validTransfer = {
  recipientEmail: "destinatario@example.com",
  currency: "USD",
  amount: 100,
};

const depositResult = {
  transaction: {
    id: "deposit-test-1",
    operation: "deposit",
    from: null,
    to: "USD",
    amount: 100,
    converted: 100,
    rate: null,
    createdAt: CREATED_AT,
  },
  balance: {
    currency: "USD",
    amount: 1100,
  },
};

const exchangeResult = {
  transaction: {
    id: "exchange-test-1",
    operation: "swap",
    from: "USD",
    to: "EUR",
    amount: 100,
    converted: 92,
    rate: 0.92,
    createdAt: CREATED_AT,
  },
  balances: [
    { currency: "USD", amount: 900 },
    { currency: "EUR", amount: 92 },
  ],
};

const transferResult: Awaited<ReturnType<typeof transfer>> = {
  transaction: {
    id: "transfer-test-1",
    transferId: "acb14144-8f58-42ea-8c79-041ef7c70134",
    operation: "transfer_sent",
    recipientEmail: "destinatario@example.com",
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
};

// ==================== FUNCIONES AUXILIARES ====================

// Simular una solicitud de Express.
function mockRequest(
  body: Record<string, unknown> = {},
  query: Record<string, unknown> = {},
  authenticated = true
): AuthRequest {
  return {
    body,
    query,
    userId: authenticated ? USER_ID : undefined,
  } as unknown as AuthRequest;
}

// Simular una respuesta de Express.
function mockResponse() {
  const status = vi.fn();
  const json = vi.fn();

  const response = {
    status,
    json,
  };

  status.mockReturnValue(response);
  json.mockReturnValue(response);

  return {
    res: response as unknown as Response,
    status,
    json,
  };
}

// Comprobar el formato de una respuesta de error.
function expectError(
  response: ReturnType<typeof mockResponse>,
  statusCode: number
) {
  expect(response.status).toHaveBeenCalledWith(statusCode);

  expect(response.json).toHaveBeenCalledWith(
    expect.objectContaining({
      error: expect.any(String),
    })
  );
}

// ==================== PREPARACIÓN ====================

beforeEach(() => {
  vi.resetAllMocks();

  // Evitar mensajes de errores simulados en la consola.
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ==================== CONTROLADOR DE DEPÓSITOS ====================

describe("Controlador de depósitos", () => {
  it("devuelve HTTP 201 cuando el depósito es exitoso", async () => {
    depositMock.mockResolvedValueOnce(depositResult);

    const req = mockRequest(validDeposit);
    const response = mockResponse();

    await createDeposit(req, response.res);

    expect(depositMock).toHaveBeenCalledWith(
      USER_ID,
      "USD",
      "100"
    );

    expect(response.status).toHaveBeenCalledWith(201);
    expect(response.json).toHaveBeenCalledWith(depositResult);
  });

  it("devuelve HTTP 401 si el usuario no está autenticado", async () => {
    const req = mockRequest(validDeposit, {}, false);
    const response = mockResponse();

    await createDeposit(req, response.res);

    expectError(response, 401);
    expect(depositMock).not.toHaveBeenCalled();
  });

  it.each(["GBP", "usd", "", null, undefined, 123])(
    "rechaza una moneda inválida: %s",
    async (currency) => {
      const req = mockRequest({
        ...validDeposit,
        currency,
      });

      const response = mockResponse();

      await createDeposit(req, response.res);

      expectError(response, 400);
      expect(depositMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    -100,
    0,
    100.123,
    "100",
    null,
    undefined,
    NaN,
    Infinity,
    10000000000000,
  ])("rechaza un importe inválido: %s", async (amount) => {
    const req = mockRequest({
      ...validDeposit,
      amount,
    });

    const response = mockResponse();

    await createDeposit(req, response.res);

    expectError(response, 400);
    expect(depositMock).not.toHaveBeenCalled();
  });

  it("rechaza una solicitud sin body", async () => {
    const req = mockRequest();
    req.body = undefined;

    const response = mockResponse();

    await createDeposit(req, response.res);

    expectError(response, 400);
    expect(depositMock).not.toHaveBeenCalled();
  });

  it("acepta importes con dos decimales", async () => {
    depositMock.mockResolvedValueOnce(depositResult);

    const req = mockRequest({
      currency: "USD",
      amount: 100.25,
    });

    const response = mockResponse();

    await createDeposit(req, response.res);

    expect(depositMock).toHaveBeenCalledWith(
      USER_ID,
      "USD",
      "100.25"
    );

    expect(response.status).toHaveBeenCalledWith(201);
  });

  it.each([
    ["WALLET_NOT_FOUND", 404],
    ["BALANCE_NOT_FOUND", 404],
    ["DATABASE_ERROR", 500],
  ] as const)(
    "devuelve el estado correcto ante el error %s",
    async (errorMessage, expectedStatus) => {
      depositMock.mockRejectedValueOnce(
        new Error(errorMessage)
      );

      const req = mockRequest(validDeposit);
      const response = mockResponse();

      await createDeposit(req, response.res);

      expectError(response, expectedStatus);
    }
  );
});

// ==================== CONTROLADOR DE CONVERSIONES ====================

describe("Controlador de conversiones", () => {
  it("devuelve HTTP 201 cuando la conversión es exitosa", async () => {
    exchangeMock.mockResolvedValueOnce(exchangeResult);

    const req = mockRequest(validExchange);
    const response = mockResponse();

    await createExchange(req, response.res);

    expect(exchangeMock).toHaveBeenCalledWith(
      USER_ID,
      "USD",
      "EUR",
      "100",
      "0.92"
    );

    expect(response.status).toHaveBeenCalledWith(201);
    expect(response.json).toHaveBeenCalledWith(exchangeResult);
  });

  it("devuelve HTTP 401 sin autenticación", async () => {
    const req = mockRequest(validExchange, {}, false);
    const response = mockResponse();

    await createExchange(req, response.res);

    expectError(response, 401);
    expect(exchangeMock).not.toHaveBeenCalled();
  });

  it.each([
    { from: "GBP", to: "EUR" },
    { from: "USD", to: "GBP" },
    { from: undefined, to: "EUR" },
    { from: "USD", to: undefined },
  ])("rechaza monedas inválidas: %j", async (currencies) => {
    const req = mockRequest({
      ...validExchange,
      ...currencies,
    });

    const response = mockResponse();

    await createExchange(req, response.res);

    expectError(response, 400);
    expect(exchangeMock).not.toHaveBeenCalled();
  });

  it("rechaza conversiones entre monedas iguales", async () => {
    const req = mockRequest({
      ...validExchange,
      from: "USD",
      to: "USD",
    });

    const response = mockResponse();

    await createExchange(req, response.res);

    expectError(response, 400);
    expect(exchangeMock).not.toHaveBeenCalled();
  });

  it.each([-100, 0, 100.123, "100", undefined])(
    "rechaza un importe inválido: %s",
    async (amount) => {
      const req = mockRequest({
        ...validExchange,
        amount,
      });

      const response = mockResponse();

      await createExchange(req, response.res);

      expectError(response, 400);
      expect(exchangeMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    -1,
    0,
    "0.92",
    undefined,
    null,
    NaN,
    Infinity,
    10000000000,
    0.000000000001,
  ])("rechaza una tasa inválida: %s", async (rate) => {
    const req = mockRequest({
      ...validExchange,
      rate,
    });

    const response = mockResponse();

    await createExchange(req, response.res);

    expectError(response, 400);
    expect(exchangeMock).not.toHaveBeenCalled();
  });

  it("devuelve HTTP 409 y una nueva vista previa si cambia la tasa", async () => {
    const preview = {
      from: "USD",
      to: "EUR",
      rate: 0.95,
      source: "frankfurter",
      updatedAt: CREATED_AT.toISOString(),
      amount: 100,
      converted: 95,
    };

    const rateError = Object.assign(
      new Error("RATE_CHANGED"),
      { preview }
    );

    exchangeMock.mockRejectedValueOnce(rateError);

    const req = mockRequest(validExchange);
    const response = mockResponse();

    await createExchange(req, response.res);

    expect(response.status).toHaveBeenCalledWith(409);

    expect(response.json).toHaveBeenCalledWith({
      error: expect.any(String),
      preview,
    });
  });

  it.each([
    ["WALLET_NOT_FOUND", 404],
    ["BALANCE_NOT_FOUND", 404],
    ["INSUFFICIENT_FUNDS", 400],
    ["INVALID_CONVERTED_AMOUNT", 400],
    ["RATES_UNAVAILABLE", 503],
    ["DATABASE_ERROR", 500],
  ] as const)(
    "devuelve el estado correcto ante el error %s",
    async (errorMessage, expectedStatus) => {
      exchangeMock.mockRejectedValueOnce(
        new Error(errorMessage)
      );

      const req = mockRequest(validExchange);
      const response = mockResponse();

      await createExchange(req, response.res);

      expectError(response, expectedStatus);
    }
  );
});

// ==================== CONTROLADOR DE TRANSFERENCIAS ====================

describe("Controlador de transferencias", () => {
  it("devuelve HTTP 201 cuando la transferencia es exitosa", async () => {
    transferMock.mockResolvedValueOnce(transferResult);

    const req = mockRequest(validTransfer);
    const response = mockResponse();

    await createTransfer(req, response.res);

    expect(transferMock).toHaveBeenCalledWith(
      USER_ID,
      "destinatario@example.com",
      "USD",
      "100"
    );

    expect(response.status).toHaveBeenCalledWith(201);
    expect(response.json).toHaveBeenCalledWith(transferResult);
  });

  it("normaliza el correo electrónico del destinatario", async () => {
    transferMock.mockResolvedValueOnce(transferResult);

    const req = mockRequest({
      ...validTransfer,
      recipientEmail: "  DESTINATARIO@EXAMPLE.COM  ",
    });

    const response = mockResponse();

    await createTransfer(req, response.res);

    expect(transferMock).toHaveBeenCalledWith(
      USER_ID,
      "destinatario@example.com",
      "USD",
      "100"
    );

    expect(response.status).toHaveBeenCalledWith(201);
  });

  it("devuelve HTTP 401 sin autenticación", async () => {
    const req = mockRequest(validTransfer, {}, false);
    const response = mockResponse();

    await createTransfer(req, response.res);

    expectError(response, 401);
    expect(transferMock).not.toHaveBeenCalled();
  });

  it.each([
    "",
    "correo-invalido",
    "usuario@",
    "@example.com",
    "usuario@example",
    "usuario con espacios@example.com",
    null,
    undefined,
    123,
    `${"a".repeat(250)}@example.com`,
  ])("rechaza un correo inválido: %s", async (recipientEmail) => {
    const req = mockRequest({
      ...validTransfer,
      recipientEmail,
    });

    const response = mockResponse();

    await createTransfer(req, response.res);

    expectError(response, 400);
    expect(transferMock).not.toHaveBeenCalled();
  });

  it.each(["GBP", "", undefined])(
    "rechaza una moneda inválida: %s",
    async (currency) => {
      const req = mockRequest({
        ...validTransfer,
        currency,
      });

      const response = mockResponse();

      await createTransfer(req, response.res);

      expectError(response, 400);
      expect(transferMock).not.toHaveBeenCalled();
    }
  );

  it.each([-100, 0, 100.123, "100", undefined])(
    "rechaza un importe inválido: %s",
    async (amount) => {
      const req = mockRequest({
        ...validTransfer,
        amount,
      });

      const response = mockResponse();

      await createTransfer(req, response.res);

      expectError(response, 400);
      expect(transferMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["RECIPIENT_NOT_FOUND", 404],
    ["SELF_TRANSFER", 400],
    ["WALLET_NOT_FOUND", 404],
    ["RECIPIENT_WALLET_NOT_FOUND", 404],
    ["INSUFFICIENT_FUNDS", 400],
    ["RECIPIENT_BALANCE_NOT_FOUND", 404],
    ["INVALID_CURRENCY", 400],
    ["INVALID_AMOUNT", 400],
    ["DATABASE_ERROR", 500],
  ] as const)(
    "devuelve el estado correcto ante el error %s",
    async (errorMessage, expectedStatus) => {
      transferMock.mockRejectedValueOnce(
        new Error(errorMessage)
      );

      const req = mockRequest(validTransfer);
      const response = mockResponse();

      await createTransfer(req, response.res);

      expectError(response, expectedStatus);
    }
  );
});

// ==================== CONTROLADOR DEL HISTORIAL ====================

describe("Controlador del historial", () => {
  it("devuelve HTTP 200 con el historial del usuario", async () => {
    const result = {
      transactions: [depositResult.transaction],
      total: 1,
    };

    historyMock.mockResolvedValueOnce(result);

    const req = mockRequest();
    const response = mockResponse();

    await listTransactions(req, response.res);

    expect(historyMock).toHaveBeenCalledWith(USER_ID, {
      operation: undefined,
      currency: undefined,
      limit: 20,
      offset: 0,
    });

    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith(result);
  });

  it("devuelve HTTP 200 cuando el historial está vacío", async () => {
    const result = {
      transactions: [],
      total: 0,
    };

    historyMock.mockResolvedValueOnce(result);

    const req = mockRequest();
    const response = mockResponse();

    await listTransactions(req, response.res);

    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith(result);
  });

  it("devuelve HTTP 401 sin autenticación", async () => {
    const req = mockRequest({}, {}, false);
    const response = mockResponse();

    await listTransactions(req, response.res);

    expectError(response, 401);
    expect(historyMock).not.toHaveBeenCalled();
  });

  it("envía correctamente los filtros y la paginación al servicio", async () => {
    historyMock.mockResolvedValueOnce({
      transactions: [],
      total: 0,
    });

    const req = mockRequest({}, {
      operation: "swap",
      currency: "EUR",
      limit: "10",
      offset: "20",
    });

    const response = mockResponse();

    await listTransactions(req, response.res);

    expect(historyMock).toHaveBeenCalledWith(USER_ID, {
      operation: "swap",
      currency: "EUR",
      limit: 10,
      offset: 20,
    });

    expect(response.status).toHaveBeenCalledWith(200);
  });

  it.each([
    "deposit",
    "buy",
    "sell",
    "swap",
    "transfer_sent",
    "transfer_received",
  ])("acepta el filtro de operación %s", async (operation) => {
    historyMock.mockResolvedValueOnce({
      transactions: [],
      total: 0,
    });

    const req = mockRequest({}, { operation });
    const response = mockResponse();

    await listTransactions(req, response.res);

    expect(historyMock).toHaveBeenCalledWith(USER_ID, {
      operation,
      currency: undefined,
      limit: 20,
      offset: 0,
    });

    expect(response.status).toHaveBeenCalledWith(200);
  });

  it.each(["invalid", "withdrawal", "", ["deposit", "swap"]])(
    "rechaza un filtro de operación inválido: %j",
    async (operation) => {
      const req = mockRequest({}, { operation });
      const response = mockResponse();

      await listTransactions(req, response.res);

      expectError(response, 400);
      expect(historyMock).not.toHaveBeenCalled();
    }
  );

  it.each(["GBP", "usd", "", ["USD", "EUR"]])(
    "rechaza un filtro de moneda inválido: %j",
    async (currency) => {
      const req = mockRequest({}, { currency });
      const response = mockResponse();

      await listTransactions(req, response.res);

      expectError(response, 400);
      expect(historyMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    "0",
    "51",
    "-1",
    "2.5",
    "abc",
    "",
    "999999999999999999",
    ["10", "20"],
  ])("rechaza un límite inválido: %j", async (limit) => {
    const req = mockRequest({}, { limit });
    const response = mockResponse();

    await listTransactions(req, response.res);

    expectError(response, 400);
    expect(historyMock).not.toHaveBeenCalled();
  });

  it.each([
    "-1",
    "1.5",
    "abc",
    "",
    "999999999999999999",
    ["0", "10"],
  ])("rechaza un offset inválido: %j", async (offset) => {
    const req = mockRequest({}, { offset });
    const response = mockResponse();

    await listTransactions(req, response.res);

    expectError(response, 400);
    expect(historyMock).not.toHaveBeenCalled();
  });

  it.each(["1", "50"])(
    "acepta los valores límite de paginación: %s",
    async (limit) => {
      historyMock.mockResolvedValueOnce({
        transactions: [],
        total: 0,
      });

      const req = mockRequest({}, {
        limit,
        offset: "0",
      });

      const response = mockResponse();

      await listTransactions(req, response.res);

      expect(historyMock).toHaveBeenCalledWith(USER_ID, {
        operation: undefined,
        currency: undefined,
        limit: Number(limit),
        offset: 0,
      });

      expect(response.status).toHaveBeenCalledWith(200);
    }
  );

  it("devuelve HTTP 500 si falla el servicio del historial", async () => {
    historyMock.mockRejectedValueOnce(
      new Error("DATABASE_ERROR")
    );

    const req = mockRequest();
    const response = mockResponse();

    await listTransactions(req, response.res);

    expectError(response, 500);
  });
});



