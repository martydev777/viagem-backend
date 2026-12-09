import pool from "../config/database";
import { getRate } from "./rates.service";
import { calculateConversion } from "../utils/currency.utils";
import { randomUUID } from "node:crypto";

// ==================== DEPÓSITOS ====================

export async function deposit(
  userId: string,
  currency: string,
  amount: string
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Buscar y bloquear la billetera del usuario autenticado.
    const walletResult = await client.query(
      `SELECT id
       FROM wallets
       WHERE user_id = $1
       FOR NO KEY UPDATE`,
      [userId]
    );

    if (walletResult.rows.length === 0) {
      throw new Error("WALLET_NOT_FOUND");
    }

    const walletId = walletResult.rows[0].id;

    // Incrementar el saldo de la moneda seleccionada.
    const balanceResult = await client.query(
      `UPDATE balances
       SET amount = amount + $1::numeric
       WHERE wallet_id = $2
       AND currency = $3
       RETURNING currency, amount`,
      [amount, walletId, currency]
    );

    if (balanceResult.rows.length === 0) {
      throw new Error("BALANCE_NOT_FOUND");
    }

    // Registrar el depósito en el historial.
    const transactionResult = await client.query(
      `INSERT INTO transactions (
        wallet_id,
        type,
        from_currency,
        amount
      )
      VALUES ($1, 'deposit', $2, $3)
      RETURNING id, amount, created_at`,
      [walletId, currency, amount]
    );

    const transaction = transactionResult.rows[0];
    const balance = balanceResult.rows[0];

    await client.query("COMMIT");

    // Adaptar la respuesta al contrato de la API.
    return {
      transaction: {
        id: transaction.id,
        operation: "deposit",
        from: null,
        to: currency,
        amount: Number(transaction.amount),
        converted: Number(transaction.amount),
        rate: null,
        createdAt: transaction.created_at,
      },
      balance: {
        currency: balance.currency,
        amount: Number(balance.amount),
      },
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ==================== COMPRA, VENTA Y CONVERSIÓN ====================

export async function exchange(
  userId: string,
  from: string,
  to: string,
  amount: string,
  expectedRate: string
) {
  // Determinar el tipo de operación.
  const operation =
    from === "ARS"
      ? "buy"
      : to === "ARS"
        ? "sell"
        : "swap";

  // Obtener la tasa de cambio actual.
  const rateInfo = await getRate(from, to);
  const rate = rateInfo.rate.toFixed(10);

  // Mantener la precisión decimal del cálculo.
  const converted = calculateConversion(
    amount,
    rateInfo.rate
  );

  // Comparar la tasa actual con la aceptada por el usuario.
  // Provisionalmente se compara con diez decimales.
  if (rate !== Number(expectedRate).toFixed(10)) {
    throw Object.assign(new Error("RATE_CHANGED"), {
      preview: {
        from,
        to,
        rate: rateInfo.rate,
        source: rateInfo.source,
        updatedAt: rateInfo.updatedAt,
        amount: Number(amount),
        converted: Number(converted),
      },
    });
  }

  if (Number(converted) <= 0) {
    throw new Error("INVALID_CONVERTED_AMOUNT");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Buscar y bloquear la billetera durante la operación.
    const walletResult = await client.query(
      `SELECT id
       FROM wallets
       WHERE user_id = $1
       FOR NO KEY UPDATE`,
      [userId]
    );

    if (walletResult.rows.length === 0) {
      throw new Error("WALLET_NOT_FOUND");
    }

    const walletId = walletResult.rows[0].id;

    // Descontar el importe si hay saldo suficiente.
    const debitResult = await client.query(
      `UPDATE balances
       SET amount = amount - $1::numeric
       WHERE wallet_id = $2
       AND currency = $3
       AND amount >= $1::numeric
       RETURNING currency, amount`,
      [amount, walletId, from]
    );

    if (debitResult.rows.length === 0) {
      throw new Error("INSUFFICIENT_FUNDS");
    }

    // Acreditar el importe en la moneda de destino.
    const creditResult = await client.query(
      `UPDATE balances
       SET amount = amount + $1::numeric
       WHERE wallet_id = $2
       AND currency = $3
       RETURNING currency, amount`,
      [converted, walletId, to]
    );

    if (creditResult.rows.length === 0) {
      throw new Error("BALANCE_NOT_FOUND");
    }

    // Registrar la conversión en el historial.
    const transactionResult = await client.query(
      `INSERT INTO transactions (
        wallet_id,
        type,
        from_currency,
        to_currency,
        amount,
        converted_amount,
        exchange_rate
      )
      VALUES ($1, 'exchange', $2, $3, $4, $5, $6)
      RETURNING id, amount, converted_amount,
                exchange_rate, created_at`,
      [
        walletId,
        from,
        to,
        amount,
        converted,
        rate,
      ]
    );

    const transaction = transactionResult.rows[0];

    await client.query("COMMIT");

    // Adaptar la respuesta al contrato de la API.
    return {
      transaction: {
        id: transaction.id,
        operation,
        from,
        to,
        amount: Number(transaction.amount),
        converted: Number(transaction.converted_amount),
        rate: Number(transaction.exchange_rate),
        createdAt: transaction.created_at,
      },
      balances: [
        {
          currency: debitResult.rows[0].currency,
          amount: Number(debitResult.rows[0].amount),
        },
        {
          currency: creditResult.rows[0].currency,
          amount: Number(creditResult.rows[0].amount),
        },
      ],
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ==================== TRANSFERENCIAS ENTRE USUARIOS ====================

export async function transfer(
  userId: string,
  recipientEmail: string,
  currency: string,
  amount: string
) {
  // Validar los datos antes de iniciar la transacción.
  if (!["ARS", "USD", "EUR"].includes(currency)) {
    throw new Error("INVALID_CURRENCY");
  }

  if (
    !/^\d{1,16}(\.\d{1,2})?$/.test(amount) ||
    Number(amount) <= 0
  ) {
    throw new Error("INVALID_AMOUNT");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Buscar al destinatario mediante su correo electrónico.
    const recipientResult = await client.query(
      `SELECT id, email
       FROM users
       WHERE email = $1`,
      [recipientEmail.trim().toLowerCase()]
    );

    if (recipientResult.rows.length === 0) {
      throw new Error("RECIPIENT_NOT_FOUND");
    }

    const recipient = recipientResult.rows[0];

    // Impedir transferencias a uno mismo.
    if (recipient.id === userId) {
      throw new Error("SELF_TRANSFER");
    }

    // Buscar y bloquear ambas billeteras en un orden fijo.
    const walletsResult = await client.query(
      `SELECT id, user_id
       FROM wallets
       WHERE user_id IN ($1, $2)
       ORDER BY id
       FOR NO KEY UPDATE`,
      [userId, recipient.id]
    );

    const senderWallet = walletsResult.rows.find(
      (wallet) => wallet.user_id === userId
    );

    const recipientWallet = walletsResult.rows.find(
      (wallet) => wallet.user_id === recipient.id
    );

    if (!senderWallet) {
      throw new Error("WALLET_NOT_FOUND");
    }

    if (!recipientWallet) {
      throw new Error("RECIPIENT_WALLET_NOT_FOUND");
    }

    // Descontar el importe al remitente.
    const debitResult = await client.query(
      `UPDATE balances
       SET amount = amount - $1::numeric
       WHERE wallet_id = $2
       AND currency = $3
       AND amount >= $1::numeric
       RETURNING currency, amount`,
      [amount, senderWallet.id, currency]
    );

    if (debitResult.rows.length === 0) {
      throw new Error("INSUFFICIENT_FUNDS");
    }

    // Acreditar el importe al destinatario.
    const creditResult = await client.query(
      `UPDATE balances
       SET amount = amount + $1::numeric
       WHERE wallet_id = $2
       AND currency = $3
       RETURNING currency, amount`,
      [amount, recipientWallet.id, currency]
    );

    if (creditResult.rows.length === 0) {
      throw new Error("RECIPIENT_BALANCE_NOT_FOUND");
    }

    // Generar un identificador compartido.
    const transferId = randomUUID();

    // Registrar la transferencia enviada.
    const sentResult = await client.query(
      `INSERT INTO transactions (
        wallet_id,
        type,
        from_currency,
        amount,
        counterparty_wallet_id,
        transfer_id
      )
      VALUES ($1, 'transfer_sent', $2, $3, $4, $5)
      RETURNING id, amount, created_at`,
      [
        senderWallet.id,
        currency,
        amount,
        recipientWallet.id,
        transferId,
      ]
    );

    // Registrar la transferencia recibida.
    await client.query(
      `INSERT INTO transactions (
        wallet_id,
        type,
        from_currency,
        amount,
        counterparty_wallet_id,
        transfer_id
      )
      VALUES ($1, 'transfer_received', $2, $3, $4, $5)`,
      [
        recipientWallet.id,
        currency,
        amount,
        senderWallet.id,
        transferId,
      ]
    );

    const transaction = sentResult.rows[0];

    await client.query("COMMIT");

    // Unificar el formato con las demás operaciones.
    return {
      transaction: {
        id: transaction.id,
        transferId,
        operation: "transfer_sent",
        recipientEmail: recipient.email,
        from: currency,
        to: currency,
        amount: Number(transaction.amount),
        converted: null,
        rate: null,
        createdAt: transaction.created_at,
      },
      balance: {
        currency: debitResult.rows[0].currency,
        amount: Number(debitResult.rows[0].amount),
      },
    };

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
}

// ==================== HISTORIAL DE TRANSACCIONES ====================

interface TransactionFilters {
  operation?: string;
  currency?: string;
  limit: number;
  offset: number;
}

export async function getTransactions(
  userId: string,
  filters: TransactionFilters
) {
  const { operation, currency, limit, offset } = filters;

  // Identificar las operaciones según su tipo y monedas.
  const operationExpression = `
    CASE
      WHEN t.type = 'exchange' THEN
        CASE
          WHEN t.from_currency = 'ARS' THEN 'buy'
          WHEN t.to_currency = 'ARS' THEN 'sell'
          ELSE 'swap'
        END
      ELSE t.type
    END
  `;

  // Consultar únicamente los movimientos del usuario autenticado.
  const conditions: string[] = ["w.user_id = $1"];
  const values: (string | number)[] = [userId];

  // Aplicar el filtro por operación.
  if (operation) {
    values.push(operation);

    conditions.push(
      `(${operationExpression}) = $${values.length}`
    );
  }

  // Aplicar el filtro por moneda de origen o destino.
  if (currency) {
    values.push(currency);

    conditions.push(
      `(t.from_currency = $${values.length}
        OR t.to_currency = $${values.length})`
    );
  }

  const whereClause = conditions.join(" AND ");

  // Contar todos los movimientos que coinciden con los filtros.
  const countResult = await pool.query(
    `SELECT COUNT(*) AS total
     FROM transactions t
     INNER JOIN wallets w ON w.id = t.wallet_id
     WHERE ${whereClause}`,
    values
  );

  const total = Number(countResult.rows[0].total);

  // Agregar los parámetros de paginación.
  const paginatedValues = [...values, limit, offset];

  const limitPosition = values.length + 1;
  const offsetPosition = values.length + 2;

  // Obtener los movimientos y los datos de las transferencias.
  const result = await pool.query(
    `SELECT
       t.id,
       t.type,
       ${operationExpression} AS operation,
       t.from_currency,
       t.to_currency,
       t.amount,
       t.converted_amount,
       t.exchange_rate,
       t.created_at,
       t.transfer_id,
       counterparty_user.email AS counterparty_email
     FROM transactions t
     INNER JOIN wallets w
       ON w.id = t.wallet_id
     LEFT JOIN wallets counterparty_wallet
       ON counterparty_wallet.id = t.counterparty_wallet_id
     LEFT JOIN users counterparty_user
       ON counterparty_user.id = counterparty_wallet.user_id
     WHERE ${whereClause}
     ORDER BY t.created_at DESC, t.id DESC
     LIMIT $${limitPosition}
     OFFSET $${offsetPosition}`,
    paginatedValues
  );

  // Adaptar los movimientos al contrato de la API.
  const transactions = result.rows.map((row) => {
    const isDeposit = row.type === "deposit";

    const isTransfer =
      row.type === "transfer_sent" ||
      row.type === "transfer_received";

    return {
      id: row.id,
      operation: row.operation,

      from: isDeposit
        ? null
        : row.from_currency,

      to: isDeposit || isTransfer
        ? row.from_currency
        : row.to_currency,

      amount: Number(row.amount),

      converted: isDeposit
        ? Number(row.amount)
        : row.converted_amount !== null
          ? Number(row.converted_amount)
          : null,

      rate: row.exchange_rate !== null
        ? Number(row.exchange_rate)
        : null,

      createdAt: row.created_at,

      // Agregar información adicional solo en transferencias.
      ...(isTransfer
        ? {
            transferId: row.transfer_id,

            ...(row.type === "transfer_sent"
              ? {
                  recipientEmail: row.counterparty_email,
                }
              : {
                  senderEmail: row.counterparty_email,
                }),
          }
        : {}),
    };
  });

  return {
    transactions,
    total,
  };
}
