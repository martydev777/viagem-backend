import pool from "../config/database";                           // la conexión a la base

export async function getWalletByUserId(userId: string) {
  const result = await pool.query(                               // busca la billetera y sus saldos juntos
    `SELECT w.id AS wallet_id, b.currency, b.amount
     FROM wallets w
     JOIN balances b ON b.wallet_id = w.id
     WHERE w.user_id = $1
     ORDER BY b.currency`,
    [userId]
  );

  if (result.rows.length === 0) {                                // si el usuario no tiene billetera
    return null;                                                 // avisa que no existe
  }

  return {                                                       // arma la respuesta
    id: result.rows[0].wallet_id,                                // el id de la billetera
    balances: result.rows.map((row) => ({                        // un objeto por cada moneda
      currency: row.currency,                                    // la moneda (ARS, EUR, USD)
      amount: Number(row.amount),                                // el saldo, pasado de texto a número
    })),
  };
}