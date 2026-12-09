import pool from "../config/database";

export async function deposit(
  userId: string,
  currency: string,
  amount: string
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Buscar la billetera del usuario autenticado.
    const walletResult = await client.query(
      `SELECT id
       FROM wallets
       WHERE user_id = $1`,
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

