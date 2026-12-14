-- Crea la billetera, los 3 saldos y el depósito inicial
-- a los usuarios que se registraron antes y no tienen billetera.
-- Se corre UNA sola vez. Si se corre de nuevo, no duplica nada.

BEGIN;

-- 1) Una billetera para cada usuario que no tiene
INSERT INTO wallets (user_id)
SELECT u.id
FROM users u
WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.user_id = u.id);

-- 2) Los 3 saldos para cada billetera que no tiene saldos (USD 1000, el resto en 0)
INSERT INTO balances (wallet_id, currency, amount)
SELECT w.id, c.currency, CASE WHEN c.currency = 'USD' THEN 1000 ELSE 0 END
FROM wallets w
CROSS JOIN (VALUES ('ARS'), ('USD'), ('EUR')) AS c(currency)
WHERE NOT EXISTS (SELECT 1 FROM balances b WHERE b.wallet_id = w.id);

-- 3) El depósito inicial para cada billetera que todavía no tiene movimientos
INSERT INTO transactions (wallet_id, type, from_currency, amount)
SELECT w.id, 'deposit', 'USD', 1000
FROM wallets w
WHERE NOT EXISTS (SELECT 1 FROM transactions t WHERE t.wallet_id = w.id);

COMMIT;