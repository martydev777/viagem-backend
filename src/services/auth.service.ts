import pool from "../config/database";                              // la conexión a la base
import { hashPassword, comparePassword } from "../utils/password";  // encriptar y comparar contraseñas
import { generateToken } from "../utils/jwt";                       // crear el token

// ==================== REGISTRO ====================

export interface RegisterData {   // los datos que trae el registro
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

const INITIAL_BALANCES = {        // con cuánto arranca cada saldo al registrarse
  ARS: 0,                         // pesos
  USD: 1000,                      // dólares (saldo de demo para poder probar operaciones)
  EUR: 0,                         // euros
};

export async function registerUser(data: RegisterData) {
  const email = data.email.trim().toLowerCase();           // email en minúscula y sin espacios

  const existing = await pool.query(                       // ¿ya existe ese email?
    "SELECT id FROM users WHERE email = $1",
    [email]
  );
  if (existing.rows.length > 0) {                          // si existe, no crea nada
    return null;
  }

  const passwordHash = await hashPassword(data.password);  // encripta la contraseña

  const client = await pool.connect();                     // pide una conexión solo para este registro

  try {
    await client.query("BEGIN");                           // abre la transacción: todo o nada

    const userResult = await client.query(                 // 1) guarda el usuario
      `INSERT INTO users (first_name, last_name, email, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, first_name, last_name, email`,
      [data.firstName.trim(), data.lastName.trim(), email, passwordHash]
    );
    const user = userResult.rows[0];                       // el usuario recién creado

    const walletResult = await client.query(               // 2) crea su billetera
      "INSERT INTO wallets (user_id) VALUES ($1) RETURNING id",
      [user.id]
    );
    const walletId = walletResult.rows[0].id;              // el id de la billetera nueva

    await client.query(                                    // 3) crea sus tres saldos en una sola consulta
      `INSERT INTO balances (wallet_id, currency, amount)
       VALUES ($1, 'ARS', $2), ($1, 'USD', $3), ($1, 'EUR', $4)`,
      [walletId, INITIAL_BALANCES.ARS, INITIAL_BALANCES.USD, INITIAL_BALANCES.EUR]
    );

    // el depósito inicial queda guardado como movimiento en el historial
    if (INITIAL_BALANCES.USD > 0) {                        // si arranca con dólares de demo
      await client.query(                                  // guarda el depósito en transactions
        `INSERT INTO transactions (wallet_id, type, from_currency, amount)
         VALUES ($1, 'deposit', 'USD', $2)`,
        [walletId, INITIAL_BALANCES.USD]
      );
    }
  

    await client.query("COMMIT");                          // salió todo bien: guarda los cambios juntos

    return user;                                           // devuelve el usuario creado
  } catch (error: any) {
    await client.query("ROLLBACK");                        // algo falló: deshace todo, no queda nada a medias

    if (error.code === "23505") {                          // 23505 = email repetido (por ejemplo, doble clic)
      return null;                                         // responde igual que si ya existía
    }

    throw error;                                           // cualquier otro error sigue hacia el controller
  } finally {
    client.release();                                      // siempre devuelve la conexión, salga bien o mal
  }
}

// ==================== LOGIN ====================

export async function loginUser(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();      // email en minúscula y sin espacios (igual que en el registro)

  const result = await pool.query(                         // busca el usuario por email
    "SELECT id, first_name, last_name, email, password_hash FROM users WHERE email = $1",
    [normalizedEmail]
  );
  const user = result.rows[0];                             // el usuario encontrado (o undefined si no existe)
  if (!user) {
    console.log("Login fallido: el email no existe");          // ← solo lo ves vos en la terminal
    return null;
  }

  const passwordOk = await comparePassword(password, user.password_hash);
  if (!passwordOk) {
    console.log("Login fallido: contraseña incorrecta");       // ← solo lo ves vos en la terminal
    return null;
  }

  const token = generateToken(user.id);                    // crea el token con el id del usuario

  return {                                                 // devuelve el token y los datos del usuario
    token,
    user: {
      id: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,                                   // sin la contraseña, nunca se devuelve
    },
  };
}
// ==================== QUIÉN SOY ====================

export async function getUserById(id: string) {
  const result = await pool.query(                                  // busca el usuario por id
    "SELECT id, first_name, last_name, email FROM users WHERE id = $1",
    [id]
  );
  const user = result.rows[0];

  if (!user) {                                                      // si no existe (ej.: lo borraron)
    return null;
  }

  return {                                                          // sus datos, sin contraseña
    id: user.id,
    firstName: user.first_name,
    lastName: user.last_name,
    email: user.email,
  };
}