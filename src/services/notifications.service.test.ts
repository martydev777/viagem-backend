import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import pool from "../config/database";
import { sendEmail } from "./email.service";
import { notifyTransaction } from "./notifications.service";

vi.mock("../config/database", () => ({
  default: {
    query: vi.fn(),
  },
}));

vi.mock("./email.service", () => ({
  sendEmail: vi.fn(),
}));

const queryMock = vi.mocked(pool.query);
const emailMock = vi.mocked(sendEmail);

const userId = "usuario-test-123";

const depositTransaction = {
  id: "transaction-test-123",
  operation: "deposit",
  from: null,
  to: "USD",
  amount: 250,
  converted: 250,
  rate: null,
  createdAt: "2026-12-14T12:00:00.000Z",
};

const exchangeTransaction = {
  ...depositTransaction,
  operation: "swap",
  from: "USD",
  to: "EUR",
  amount: 100,
  converted: 92,
  rate: 0.92,
};

const transferTransaction = {
  ...depositTransaction,
  operation: "transfer_sent",
  from: "USD",
  to: "USD",
  amount: 150,
  converted: null,
  transferId: "transfer-test-123",
  recipientEmail: "receptor@example.com",
};

describe("Servicio de notificaciones", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("EMAIL_NOTIFICATIONS_ENABLED", "true");

    queryMock.mockResolvedValue({
      rows: [
        {
          first_name: "Florencia",
          email: "usuario@example.com",
        },
      ],
    } as never);

    emailMock.mockResolvedValue(true);

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(async () => {
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function executeNotification(
    transaction: Parameters<typeof notifyTransaction>[1]
  ) {
    const pending = notifyTransaction(
      userId,
      transaction
    );

    await vi.runAllTimersAsync();
    await pending;
  }

  it("notifica un depósito correctamente", async () => {
    await executeNotification(depositTransaction);

    expect(emailMock).toHaveBeenCalledTimes(1);

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "usuario@example.com",
        subject: "VIAGEM - Depósito realizado",
        text: expect.stringContaining("250,00 USD"),
      })
    );
  });

  it("obtiene el destinatario desde PostgreSQL", async () => {
    await executeNotification(depositTransaction);

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining("FROM users"),
      [userId]
    );
  });

  it("incluye la referencia de la operación", async () => {
    await executeNotification(depositTransaction);

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          "transaction-test-123"
        ),
      })
    );
  });

  it("incluye la fecha de la operación", async () => {
    await executeNotification(depositTransaction);

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          "2026-12-14T12:00:00.000Z"
        ),
      })
    );
  });

  it("notifica una conversión correctamente", async () => {
    await executeNotification(exchangeTransaction);

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "VIAGEM - Conversión realizada",
        text: expect.stringContaining("92,00 EUR"),
      })
    );
  });

  it("incluye la tasa de cambio", async () => {
    await executeNotification(exchangeTransaction);

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringContaining(
          "Tasa de cambio: 0.92"
        ),
      })
    );
  });

  it("notifica una compra de divisas", async () => {
    await executeNotification({
      ...exchangeTransaction,
      operation: "buy",
      from: "ARS",
      to: "USD",
    });

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "VIAGEM - Compra de divisas confirmada",
      })
    );
  });

  it("notifica una venta de divisas", async () => {
    await executeNotification({
      ...exchangeTransaction,
      operation: "sell",
      from: "USD",
      to: "ARS",
    });

    expect(emailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "VIAGEM - Venta de divisas confirmada",
      })
    );
  });

  it("envía dos correos por una transferencia", async () => {
    await executeNotification(transferTransaction);

    expect(emailMock).toHaveBeenCalledTimes(2);
  });

  it("notifica correctamente al remitente", async () => {
    await executeNotification(transferTransaction);

    expect(emailMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        to: "usuario@example.com",
        subject: "VIAGEM - Transferencia enviada",
      })
    );
  });

  it("notifica correctamente al receptor", async () => {
    await executeNotification(transferTransaction);

    expect(emailMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        to: "receptor@example.com",
        subject: "VIAGEM - Transferencia recibida",
      })
    );
  });

  it("utiliza la misma referencia en ambos correos", async () => {
    await executeNotification(transferTransaction);

    for (const [email] of emailMock.mock.calls) {
      expect(email.text).toContain(
        "transfer-test-123"
      );
    }
  });

  it("respeta la separación entre envíos", async () => {
    const timestamps: number[] = [];

    emailMock.mockImplementation(async () => {
      timestamps.push(Date.now());
      return true;
    });

    await executeNotification(transferTransaction);

    expect(timestamps).toHaveLength(2);

    expect(
      timestamps[1] - timestamps[0]
    ).toBeGreaterThanOrEqual(1100);
  });

  it("no envía correos si las notificaciones están desactivadas", async () => {
    vi.stubEnv("EMAIL_NOTIFICATIONS_ENABLED", "false");

    await executeNotification(depositTransaction);

    expect(emailMock).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("no envía correos reales en el entorno de testing", async () => {
    vi.stubEnv("NODE_ENV", "test");

    await executeNotification(depositTransaction);

    expect(emailMock).not.toHaveBeenCalled();
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("no envía correos si el usuario no existe", async () => {
    queryMock.mockResolvedValue({
      rows: [],
    } as never);

    await executeNotification(depositTransaction);

    expect(emailMock).not.toHaveBeenCalled();
  });

  it("controla errores al consultar PostgreSQL", async () => {
    queryMock.mockRejectedValue(
      new Error("Base de datos no disponible")
    );

    await executeNotification(depositTransaction);

    expect(emailMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("controla un fallo de AWS SES", async () => {
    emailMock.mockResolvedValue(false);

    await executeNotification(depositTransaction);

    expect(emailMock).toHaveBeenCalledTimes(1);
  });

  it("controla excepciones inesperadas del servicio de correo", async () => {
    emailMock.mockRejectedValue(
      new Error("Error inesperado")
    );

    await executeNotification(depositTransaction);

    expect(console.error).toHaveBeenCalled();
  });

  it("intenta notificar al receptor aunque falle el envío al remitente", async () => {
    emailMock
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await executeNotification(transferTransaction);

    expect(emailMock).toHaveBeenCalledTimes(2);

    expect(emailMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        to: "receptor@example.com",
      })
    );
  });
});

