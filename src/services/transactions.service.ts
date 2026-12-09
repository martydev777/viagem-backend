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

    return {
      transaction: {
        id: transaction.id,
        operation: "deposit",
        fromCurrency: null,
        toCurrency: currency,
        amount: transaction.amount,
        convertedAmount: transaction.amount,
        rate: null,
        createdAt: transaction.created_at,
      },
      balance: {
        currency: balance.currency,
        amount: balance.amount,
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
  fromCurrency: string,
  toCurrency: string,
  amount: string,
  expectedConvertedAmount: string
) {
  // Determinar el tipo de operación.
  const operation =
    fromCurrency === "ARS"
      ? "buy"
      : toCurrency === "ARS"
        ? "sell"
        : "swap";

  // Obtener la tasa de cambio.
  const rateInfo = await getRate(fromCurrency, toCurrency);
  const rate = rateInfo.rate.toFixed(10);

  // Utilizar el mismo cálculo decimal que la vista previa.
  const convertedAmount = calculateConversion(
    amount,
    rateInfo.rate
  );

  if (Number(convertedAmount) <= 0) {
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

    // Comprobar si cambió el importe de la vista previa.
    const comparisonResult = await client.query(
      `SELECT ABS($1::numeric - $2::numeric) > 0.01 AS changed`,
      [convertedAmount, expectedConvertedAmount]
    );

    if (comparisonResult.rows[0].changed) {
      throw Object.assign(new Error("RATE_CHANGED"), {
        preview: {
          from: fromCurrency,
          to: toCurrency,
          amount: Number(amount),
          converted: Number(convertedAmount),
          rate: rateInfo.rate,
          source: rateInfo.source,
          updatedAt: rateInfo.updatedAt,
        },
      });
    }

    // Descontar el importe si hay saldo suficiente.
    const debitResult = await client.query(
      `UPDATE balances
       SET amount = amount - $1::numeric
       WHERE wallet_id = $2
       AND currency = $3
       AND amount >= $1::numeric
       RETURNING currency, amount`,
      [amount, walletId, fromCurrency]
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
      [convertedAmount, walletId, toCurrency]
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
        fromCurrency,
        toCurrency,
        amount,
        convertedAmount,
        rate,
      ]
    );

    const transaction = transactionResult.rows[0];

    await client.query("COMMIT");

    return {
      transaction: {
        id: transaction.id,
        operation,
        fromCurrency,
        toCurrency,
        amount: transaction.amount,
        convertedAmount: transaction.converted_amount,
        rate: transaction.exchange_rate,
        createdAt: transaction.created_at,
      },
      balances: [
        debitResult.rows[0],
        creditResult.rows[0],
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

    // Descontar el importe al remitente si tiene saldo suficiente.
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

    // Generar un identificador compartido para ambos movimientos.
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

    // Confirmar todos los cambios.
    await client.query("COMMIT");

    return {
      transaction: {
        id: transaction.id,
        transferId,
        operation: "transfer_sent",
        recipientEmail: recipient.email,
        fromCurrency: currency,
        toCurrency: currency,
        amount: transaction.amount,
        convertedAmount: null,
        rate: null,
        createdAt: transaction.created_at,
      },
      balance: debitResult.rows[0],
    };

  } catch (error) {
    // Revertir todos los cambios si ocurre algún error.
    await client.query("ROLLBACK");
    throw error;

  } finally {
    client.release();
  }
}

