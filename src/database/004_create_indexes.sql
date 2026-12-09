-- Optimiza las consultas del historial de transacciones
-- por billetera, ordenadas por fecha descendente.

CREATE INDEX IF NOT EXISTS idx_transactions_wallet_created
ON transactions (wallet_id, created_at DESC);

