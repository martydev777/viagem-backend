import {
  describe,
  it,
  expect,
  afterAll,
} from "vitest";

import pool from "../../config/database";

afterAll(async () => {
  await pool.end();
});

describe("Integración con PostgreSQL", () => {
  it("establece una conexión real con PostgreSQL", async () => {
    const result = await pool.query(
      "SELECT 1 AS connected"
    );

    expect(result.rows[0].connected).toBe(1);
  });

  it("utiliza exclusivamente la base de datos de integración", async () => {
    const result = await pool.query(
      "SELECT current_database() AS database"
    );

    expect(result.rows[0].database).toBe(
      "viagem_integration_test"
    );
  });

  it("contiene las cuatro tablas principales", async () => {
    const result = await pool.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
    `);

    const tables = result.rows.map(
      (row) => row.table_name
    );

    expect(tables).toEqual(
      expect.arrayContaining([
        "users",
        "wallets",
        "balances",
        "transactions",
      ])
    );
  });

  it("contiene las columnas necesarias para transferencias", async () => {
    const result = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'transactions'
    `);

    const columns = result.rows.map(
      (row) => row.column_name
    );

    expect(columns).toEqual(
      expect.arrayContaining([
        "counterparty_wallet_id",
        "transfer_id",
      ])
    );
  });

  it("contiene los índices de historial y transferencias", async () => {
    const result = await pool.query(`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'transactions'
    `);

    const indexes = result.rows.map(
      (row) => row.indexname
    );

    expect(indexes).toEqual(
      expect.arrayContaining([
        "idx_transactions_wallet_created",
        "idx_transactions_transfer_type",
      ])
    );
  });
});

