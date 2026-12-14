import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterAll,
} from "vitest";

import { randomUUID } from "node:crypto";

import pool from "../../config/database";

import {
  registerUser,
} from "../../services/auth.service";

import {
  deposit,
  exchange,
  transfer,
  getTransactions,
} from "../../services/transactions.service";

import { getRate } from "../../services/rates.service";

// ==================== TASAS CONTROLADAS ====================

// Simulamos únicamente el proveedor externo de tasas.
// PostgreSQL y los servicios financieros son reales.

vi.mock("../../services/rates.service", () => ({
  getRate: vi.fn(),
}));

const rateMock = vi.mocked(getRate);

// ==================== DATOS DE PRUEBA ====================

const createdUserIds: string[] = [];

let senderId: string;
let recipientId: string;
let recipientEmail: string;

let databaseVerified = false;

// ==================== SEGURIDAD ====================

beforeAll(async () => {
  const result = await pool.query(`
    SELECT
      current_database() AS database,
      host(inet_server_addr()) AS host,
      inet_server_port() AS port
  `);

  const connection = result.rows[0];

  console.log("[Integración] Conexión verificada:", {
    database: connection.database,
    host: connection.host,
    port: connection.port,
  });

  if (
    connection.database !== "viagem_integration_test" ||
    !["127.0.0.1", "::1"].includes(connection.host) ||
    Number(connection.port) !== 5432
  ) {
    throw new Error(
      "Conexión no autorizada para pruebas de integración"
    );
  }

  databaseVerified = true;
});

// ==================== FUNCIONES AUXILIARES ====================

async function createTestUser() {
  const email = `integration-${randomUUID()}@example.com`;

  const user = await registerUser({
    firstName: "Usuario",
    lastName: "Integracion",
    email,
    password: "IntegrationTest123!",
  });

  if (!user) {
    throw new Error(
      "No se pudo crear el usuario de prueba"
    );
  }

  createdUserIds.push(user.id);

  return user;
}

async function getBalance(
  userId: string,
  currency: string
): Promise<number> {
  const result = await pool.query(
    `
      SELECT b.amount
      FROM balances b
      INNER JOIN wallets w
        ON w.id = b.wallet_id
      WHERE w.user_id = $1
        AND b.currency = $2
    `,
    [userId, currency]
  );

  if (result.rows.length !== 1) {
    throw new Error(
      "No se encontró el saldo esperado"
    );
  }

  return Number(result.rows[0].amount);
}

async function getTransactionCount(
  userId: string
): Promise<number> {
  const result = await pool.query(
    `
      SELECT COUNT(*) AS total
      FROM transactions t
      INNER JOIN wallets w
        ON w.id = t.wallet_id
      WHERE w.user_id = $1
    `,
    [userId]
  );

  return Number(result.rows[0].total);
}

function mockRate(
  from: string,
  to: string,
  rate: number
) {
  rateMock.mockResolvedValue({
    from,
    to,
    rate,
    source: "frankfurter",
    updatedAt: new Date().toISOString(),
  });
}

// ==================== PREPARACIÓN ====================

beforeEach(async () => {
  if (!databaseVerified) {
    throw new Error(
      "La base de datos de integración no fue verificada"
    );
  }

  vi.resetAllMocks();

  const sender = await createTestUser();
  const recipient = await createTestUser();

  senderId = sender.id;
  recipientId = recipient.id;
  recipientEmail = recipient.email;
});

// ==================== LIMPIEZA SEGURA ====================

afterAll(async () => {
  try {
    if (
      databaseVerified &&
      createdUserIds.length > 0
    ) {
      const client = await pool.connect();

      try {
        await client.query("BEGIN");

        await client.query(
          `
            DELETE FROM transactions
            WHERE wallet_id IN (
              SELECT id
              FROM wallets
              WHERE user_id = ANY($1::uuid[])
            )
            OR counterparty_wallet_id IN (
              SELECT id
              FROM wallets
              WHERE user_id = ANY($1::uuid[])
            )
          `,
          [createdUserIds]
        );

        await client.query(
          `
            DELETE FROM balances
            WHERE wallet_id IN (
              SELECT id
              FROM wallets
              WHERE user_id = ANY($1::uuid[])
            )
          `,
          [createdUserIds]
        );

        await client.query(
          `
            DELETE FROM wallets
            WHERE user_id = ANY($1::uuid[])
          `,
          [createdUserIds]
        );

        await client.query(
          `
            DELETE FROM users
            WHERE id = ANY($1::uuid[])
          `,
          [createdUserIds]
        );

        await client.query("COMMIT");

      } catch (error) {
        await client.query("ROLLBACK");
        throw error;

      } finally {
        client.release();
      }
    }

  } finally {
    await pool.end();
  }
});

// ==================== REGISTRO ====================

describe("Integración: registro de usuarios", () => {
  it("crea una billetera con los tres saldos iniciales", async () => {
    expect(
      await getBalance(senderId, "USD")
    ).toBe(1000);

    expect(
      await getBalance(senderId, "ARS")
    ).toBe(0);

    expect(
      await getBalance(senderId, "EUR")
    ).toBe(0);

    const result = await pool.query(
      `
        SELECT COUNT(*) AS total
        FROM wallets
        WHERE user_id = $1
      `,
      [senderId]
    );

    expect(Number(result.rows[0].total)).toBe(1);
  });

  it("registra el depósito inicial en el historial", async () => {
    const history = await getTransactions(
      senderId,
      {
        limit: 20,
        offset: 0,
      }
    );

    expect(history.total).toBe(1);

    expect(history.transactions[0]).toMatchObject({
      operation: "deposit",
      from: null,
      to: "USD",
      amount: 1000,
      converted: 1000,
      rate: null,
    });
  });

  it("rechaza un registro con correo duplicado", async () => {
    const duplicate = await registerUser({
      firstName: "Duplicado",
      lastName: "Integracion",
      email: recipientEmail,
      password: "IntegrationTest123!",
    });

    expect(duplicate).toBeNull();

    const result = await pool.query(
      `
        SELECT COUNT(*) AS total
        FROM users
        WHERE email = $1
      `,
      [recipientEmail]
    );

    expect(Number(result.rows[0].total)).toBe(1);
  });
});

// ==================== DEPÓSITOS ====================

describe("Integración: depósitos", () => {
  it("actualiza el saldo real y registra el movimiento", async () => {
    const result = await deposit(
      senderId,
      "USD",
      "200.00"
    );

    expect(result.balance.amount).toBe(1200);

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1200);

    expect(
      await getTransactionCount(senderId)
    ).toBe(2);
  });

  it("mantiene la precisión de los importes decimales", async () => {
    await deposit(senderId, "USD", "0.10");
    await deposit(senderId, "USD", "0.20");

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1000.30);

    expect(
      await getTransactionCount(senderId)
    ).toBe(3);
  });
});

// ==================== CONVERSIONES ====================

describe("Integración: conversiones", () => {
  it("compra dólares utilizando pesos argentinos", async () => {
    await deposit(
      senderId,
      "ARS",
      "150000.00"
    );

    mockRate("ARS", "USD", 0.001);

    const result = await exchange(
      senderId,
      "ARS",
      "USD",
      "100000.00",
      "0.001"
    );

    expect(result.transaction.operation).toBe("buy");
    expect(result.transaction.converted).toBe(100);

    expect(
      await getBalance(senderId, "ARS")
    ).toBe(50000);

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1100);
  });

  it("vende dólares y acredita pesos argentinos", async () => {
    mockRate("USD", "ARS", 1500);

    const result = await exchange(
      senderId,
      "USD",
      "ARS",
      "100.00",
      "1500"
    );

    expect(result.transaction.operation).toBe("sell");

    expect(
      await getBalance(senderId, "USD")
    ).toBe(900);

    expect(
      await getBalance(senderId, "ARS")
    ).toBe(150000);
  });

  it("intercambia dólares por euros con precisión decimal", async () => {
    mockRate("USD", "EUR", 0.92048);

    const result = await exchange(
      senderId,
      "USD",
      "EUR",
      "100.00",
      "0.92048"
    );

    expect(result.transaction.operation).toBe("swap");

    expect(result.transaction.converted).toBe(92.05);

    expect(
      await getBalance(senderId, "USD")
    ).toBe(900);

    expect(
      await getBalance(senderId, "EUR")
    ).toBe(92.05);
  });

  it("rechaza una conversión con fondos insuficientes", async () => {
    mockRate("USD", "EUR", 0.92);

    await expect(
      exchange(
        senderId,
        "USD",
        "EUR",
        "2000.00",
        "0.92"
      )
    ).rejects.toThrow("INSUFFICIENT_FUNDS");

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1000);

    expect(
      await getBalance(senderId, "EUR")
    ).toBe(0);

    expect(
      await getTransactionCount(senderId)
    ).toBe(1);
  });

  it("no modifica los saldos cuando cambia la cotización", async () => {
    mockRate("USD", "EUR", 0.95);

    await expect(
      exchange(
        senderId,
        "USD",
        "EUR",
        "100.00",
        "0.92"
      )
    ).rejects.toThrow("RATE_CHANGED");

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1000);

    expect(
      await getBalance(senderId, "EUR")
    ).toBe(0);

    expect(
      await getTransactionCount(senderId)
    ).toBe(1);
  });
});

// ==================== TRANSFERENCIAS ====================

describe("Integración: transferencias", () => {
  it("actualiza correctamente las dos billeteras", async () => {
    await transfer(
      senderId,
      recipientEmail,
      "USD",
      "100.00"
    );

    expect(
      await getBalance(senderId, "USD")
    ).toBe(900);

    expect(
      await getBalance(recipientId, "USD")
    ).toBe(1100);

    expect(
      await getTransactionCount(senderId)
    ).toBe(2);

    expect(
      await getTransactionCount(recipientId)
    ).toBe(2);
  });

  it("registra dos movimientos vinculados por el mismo transferId", async () => {
    const result = await transfer(
      senderId,
      recipientEmail,
      "USD",
      "100.00"
    );

    const transactions = await pool.query(
      `
        SELECT
          type,
          amount,
          transfer_id,
          wallet_id,
          counterparty_wallet_id
        FROM transactions
        WHERE transfer_id = $1
      `,
      [result.transaction.transferId]
    );

    expect(transactions.rows).toHaveLength(2);

    const sent = transactions.rows.find(
      (row) => row.type === "transfer_sent"
    );

    const received = transactions.rows.find(
      (row) => row.type === "transfer_received"
    );

    expect(sent).toBeDefined();
    expect(received).toBeDefined();

    expect(Number(sent.amount)).toBe(100);
    expect(Number(received.amount)).toBe(100);

    expect(sent.transfer_id).toBe(
      received.transfer_id
    );

    expect(sent.wallet_id).toBe(
      received.counterparty_wallet_id
    );

    expect(received.wallet_id).toBe(
      sent.counterparty_wallet_id
    );
  });

  it("rechaza una transferencia sin fondos suficientes", async () => {
    await expect(
      transfer(
        senderId,
        recipientEmail,
        "USD",
        "2000.00"
      )
    ).rejects.toThrow("INSUFFICIENT_FUNDS");

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1000);

    expect(
      await getBalance(recipientId, "USD")
    ).toBe(1000);

    expect(
      await getTransactionCount(senderId)
    ).toBe(1);

    expect(
      await getTransactionCount(recipientId)
    ).toBe(1);
  });

  it("rechaza transferencias a destinatarios inexistentes", async () => {
    await expect(
      transfer(
        senderId,
        `${randomUUID()}@example.com`,
        "USD",
        "100.00"
      )
    ).rejects.toThrow("RECIPIENT_NOT_FOUND");

    expect(
      await getBalance(senderId, "USD")
    ).toBe(1000);

    expect(
      await getTransactionCount(senderId)
    ).toBe(1);
  });
});

// ==================== HISTORIAL ====================

describe("Integración: historial y privacidad", () => {
  it("devuelve únicamente los movimientos del usuario consultado", async () => {
    const senderDeposit = await deposit(
      senderId,
      "USD",
      "200.00"
    );

    const recipientDeposit = await deposit(
      recipientId,
      "USD",
      "500.00"
    );

    const history = await getTransactions(
      senderId,
      {
        limit: 20,
        offset: 0,
      }
    );

    const ids = history.transactions.map(
      (transaction) => transaction.id
    );

    expect(history.total).toBe(2);

    expect(ids).toContain(
      senderDeposit.transaction.id
    );

    expect(ids).not.toContain(
      recipientDeposit.transaction.id
    );
  });

  it("filtra los movimientos reales por operación y moneda", async () => {
    await deposit(senderId, "ARS", "5000.00");

    mockRate("USD", "EUR", 0.92);

    await exchange(
      senderId,
      "USD",
      "EUR",
      "100.00",
      "0.92"
    );

    const history = await getTransactions(
      senderId,
      {
        operation: "swap",
        currency: "EUR",
        limit: 20,
        offset: 0,
      }
    );

    expect(history.total).toBe(1);

    expect(history.transactions[0]).toMatchObject({
      operation: "swap",
      from: "USD",
      to: "EUR",
      amount: 100,
      converted: 92,
    });
  });

  it("pagina los movimientos sin repetir registros", async () => {
    await deposit(senderId, "USD", "10.00");
    await deposit(senderId, "USD", "20.00");
    await deposit(senderId, "USD", "30.00");

    const firstPage = await getTransactions(
      senderId,
      {
        limit: 2,
        offset: 0,
      }
    );

    const secondPage = await getTransactions(
      senderId,
      {
        limit: 2,
        offset: 2,
      }
    );

    expect(firstPage.total).toBe(4);
    expect(secondPage.total).toBe(4);

    expect(firstPage.transactions).toHaveLength(2);
    expect(secondPage.transactions).toHaveLength(2);

    const ids = [
      ...firstPage.transactions.map((t) => t.id),
      ...secondPage.transactions.map((t) => t.id),
    ];

    expect(new Set(ids).size).toBe(4);
  });

  it("muestra correctamente transferencias enviadas y recibidas", async () => {
    const result = await transfer(
      senderId,
      recipientEmail,
      "USD",
      "50.00"
    );

    const senderHistory = await getTransactions(
      senderId,
      {
        operation: "transfer_sent",
        limit: 20,
        offset: 0,
      }
    );

    const recipientHistory = await getTransactions(
      recipientId,
      {
        operation: "transfer_received",
        limit: 20,
        offset: 0,
      }
    );

    expect(senderHistory.total).toBe(1);
    expect(recipientHistory.total).toBe(1);

    expect(senderHistory.transactions[0]).toMatchObject({
      operation: "transfer_sent",
      transferId: result.transaction.transferId,
      recipientEmail,
      amount: 50,
    });

    expect(recipientHistory.transactions[0]).toMatchObject({
      operation: "transfer_received",
      transferId: result.transaction.transferId,
      amount: 50,
    });
  });
});



