BEGIN;

-- Incorporar la billetera contraparte.
ALTER TABLE transactions
ADD COLUMN counterparty_wallet_id UUID;

-- Identificador compartido entre los dos movimientos.
ALTER TABLE transactions
ADD COLUMN transfer_id UUID;

-- Relacionar la contraparte con una billetera existente.
ALTER TABLE transactions
ADD CONSTRAINT fk_transactions_counterparty
FOREIGN KEY (counterparty_wallet_id)
REFERENCES wallets(id);

-- Ampliar los tipos de movimientos permitidos.
ALTER TABLE transactions
DROP CONSTRAINT valid_transaction_type;

ALTER TABLE transactions
ADD CONSTRAINT valid_transaction_type
CHECK (
    type IN (
        'deposit',
        'withdrawal',
        'exchange',
        'transfer_sent',
        'transfer_received'
    )
);

-- Validar los datos de las transferencias.
ALTER TABLE transactions
ADD CONSTRAINT valid_transfer
CHECK (
    (
        type IN ('transfer_sent', 'transfer_received')
        AND counterparty_wallet_id IS NOT NULL
        AND transfer_id IS NOT NULL
        AND wallet_id <> counterparty_wallet_id
        AND to_currency IS NULL
        AND converted_amount IS NULL
        AND exchange_rate IS NULL
    )
    OR
    (
        type NOT IN ('transfer_sent', 'transfer_received')
        AND counterparty_wallet_id IS NULL
        AND transfer_id IS NULL
    )
);

-- Evitar movimientos duplicados de una transferencia.
CREATE UNIQUE INDEX idx_transactions_transfer_type
ON transactions (transfer_id, type)
WHERE transfer_id IS NOT NULL;

COMMIT;

