import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import {
  deposit,
  exchange,
  transfer,
  getTransactions,
} from "../services/transactions.service";
import { notifyTransaction } from "../services/notifications.service";

const VALID_CURRENCIES = ["ARS", "USD", "EUR"];

const VALID_OPERATIONS = [
  "deposit",
  "buy",
  "sell",
  "swap",
  "transfer_sent",
  "transfer_received",
];

// ==================== VALIDACIONES COMUNES ====================

function isValidCurrency(currency: unknown): currency is string {
  return (
    typeof currency === "string" &&
    VALID_CURRENCIES.includes(currency)
  );
}

function isValidAmount(amount: unknown): amount is number {
  return (
    typeof amount === "number" &&
    Number.isFinite(amount) &&
    amount > 0 &&
    /^\d{1,13}(\.\d{1,2})?$/.test(String(amount))
  );
}

function isValidRate(rate: unknown): rate is number {
  return (
    typeof rate === "number" &&
    Number.isFinite(rate) &&
    rate > 0 &&
    rate < 10000000000 &&
    Number(rate.toFixed(10)) > 0
  );
}

// ==================== DEPÓSITOS ====================

export async function createDeposit(
  req: AuthRequest,
  res: Response
) {
  try {
    const { currency, amount } = req.body ?? {};

    // Validar la autenticación.
    if (!req.userId) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    // Validar la moneda.
    if (!isValidCurrency(currency)) {
      return res.status(400).json({
        error: "Las monedas válidas son ARS, USD y EUR",
      });
    }

    // Validar el importe.
    if (!isValidAmount(amount)) {
      return res.status(400).json({
        error: "Ingresá un monto válido, positivo y con hasta 2 decimales",
      });
    }

    // Ejecutar el depósito.
    const result = await deposit(
      req.userId,
      currency,
      String(amount)
    );

    // Notificar después de confirmar la operación financiera.
    void notifyTransaction(req.userId, result.transaction);

    return res.status(201).json(result);

  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "WALLET_NOT_FOUND":
          return res.status(404).json({
            error: "Billetera no encontrada",
          });

        case "BALANCE_NOT_FOUND":
          return res.status(404).json({
            error: "Saldo de la moneda no encontrado",
          });
      }
    }

    console.error(error);

    return res.status(500).json({
      error: "Error interno del servidor",
    });
  }
}

// ==================== COMPRA, VENTA Y CONVERSIÓN ====================

export async function createExchange(
  req: AuthRequest,
  res: Response
) {
  try {
    const {
      from,
      to,
      amount,
      rate,
    } = req.body ?? {};

    // Validar la autenticación.
    if (!req.userId) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    // Validar las monedas.
    if (!isValidCurrency(from) || !isValidCurrency(to)) {
      return res.status(400).json({
        error: "Las monedas válidas son ARS, USD y EUR",
      });
    }

    // Las monedas deben ser diferentes.
    if (from === to) {
      return res.status(400).json({
        error: "Elegí dos monedas distintas",
      });
    }

    // Validar el importe.
    if (!isValidAmount(amount)) {
      return res.status(400).json({
        error: "Ingresá un monto válido, positivo y con hasta 2 decimales",
      });
    }

    // Validar la tasa aceptada en la vista previa.
    if (!isValidRate(rate)) {
      return res.status(400).json({
        error: "Debés indicar una tasa de cambio válida",
      });
    }

    // Ejecutar la conversión.
    const result = await exchange(
      req.userId,
      from,
      to,
      String(amount),
      String(rate)
    );

    // Notificar después de confirmar la operación financiera.
    void notifyTransaction(req.userId, result.transaction);

    return res.status(201).json(result);

  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "WALLET_NOT_FOUND":
          return res.status(404).json({
            error: "Billetera no encontrada",
          });

        case "BALANCE_NOT_FOUND":
          return res.status(404).json({
            error: "Saldo de la moneda no encontrado",
          });

        case "INSUFFICIENT_FUNDS":
          return res.status(400).json({
            error: `No tenés saldo suficiente en ${req.body.from}`,
          });

        case "INVALID_CONVERTED_AMOUNT":
          return res.status(400).json({
            error: "El monto es muy chico para esta operación",
          });

        case "RATE_CHANGED":
          return res.status(409).json({
            error: "La tasa cambió. Revisá la nueva vista previa y confirmá de nuevo.",
            preview: (error as Error & { preview?: unknown }).preview,
          });

        case "RATES_UNAVAILABLE":
          return res.status(503).json({
            error: "No pudimos obtener la tasa de cambio. Probá de nuevo en unos minutos.",
          });
      }
    }

    console.error(error);

    return res.status(500).json({
      error: "Error interno del servidor",
    });
  }
}

// ==================== TRANSFERENCIAS ENTRE USUARIOS ====================

export async function createTransfer(
  req: AuthRequest,
  res: Response
) {
  try {
    const {
      recipientEmail,
      currency,
      amount,
    } = req.body ?? {};

    // Validar la autenticación del remitente.
    if (!req.userId) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    // Validar el correo electrónico del destinatario.
    if (typeof recipientEmail !== "string") {
      return res.status(400).json({
        error: "Debés indicar el correo electrónico del destinatario",
      });
    }

    const normalizedEmail = recipientEmail.trim().toLowerCase();

    if (
      normalizedEmail.length > 255 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      return res.status(400).json({
        error: "El correo electrónico del destinatario no es válido",
      });
    }

    // Validar la moneda.
    if (!isValidCurrency(currency)) {
      return res.status(400).json({
        error: "Las monedas válidas son ARS, USD y EUR",
      });
    }

    // Validar el importe.
    if (!isValidAmount(amount)) {
      return res.status(400).json({
        error: "Ingresá un monto válido, positivo y con hasta 2 decimales",
      });
    }

    // Ejecutar la transferencia.
    const result = await transfer(
      req.userId,
      normalizedEmail,
      currency,
      String(amount)
    );

    // Notificar después de confirmar la operación financiera.
    void notifyTransaction(req.userId, result.transaction);

    return res.status(201).json(result);

  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "RECIPIENT_NOT_FOUND":
          return res.status(404).json({
            error: "No existe un usuario con ese correo electrónico",
          });

        case "SELF_TRANSFER":
          return res.status(400).json({
            error: "No podés realizar una transferencia a tu propia billetera",
          });

        case "WALLET_NOT_FOUND":
          return res.status(404).json({
            error: "Billetera no encontrada",
          });

        case "RECIPIENT_WALLET_NOT_FOUND":
          return res.status(404).json({
            error: "El destinatario no tiene una billetera disponible",
          });

        case "INSUFFICIENT_FUNDS":
          return res.status(400).json({
            error: `No tenés saldo suficiente en ${req.body.currency}`,
          });

        case "RECIPIENT_BALANCE_NOT_FOUND":
          return res.status(404).json({
            error: "El destinatario no tiene disponible esa moneda",
          });

        case "INVALID_CURRENCY":
          return res.status(400).json({
            error: "La moneda no es válida",
          });

        case "INVALID_AMOUNT":
          return res.status(400).json({
            error: "El importe no es válido",
          });
      }
    }

    console.error(error);

    return res.status(500).json({
      error: "Error interno del servidor",
    });
  }
}

// ==================== HISTORIAL DE TRANSACCIONES ====================

export async function listTransactions(
  req: AuthRequest,
  res: Response
) {
  try {
    // Validar la autenticación.
    if (!req.userId) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    // Obtener los filtros y parámetros de paginación.
    const {
      operation,
      currency,
      limit = "20",
      offset = "0",
    } = req.query;

    // Validar el filtro por operación.
    if (
      operation !== undefined &&
      (
        typeof operation !== "string" ||
        !VALID_OPERATIONS.includes(operation)
      )
    ) {
      return res.status(400).json({
        error: "El tipo de operación no es válido",
      });
    }

    // Validar el filtro por moneda.
    if (
      currency !== undefined &&
      !isValidCurrency(currency)
    ) {
      return res.status(400).json({
        error: "Las monedas válidas son ARS, USD y EUR",
      });
    }

    // Validar el formato del límite.
    if (
      typeof limit !== "string" ||
      !/^\d+$/.test(limit)
    ) {
      return res.status(400).json({
        error: "El límite debe ser un número entero entre 1 y 50",
      });
    }

    const limitNumber = Number(limit);

    // Validar el rango del límite.
    if (
      !Number.isSafeInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 50
    ) {
      return res.status(400).json({
        error: "El límite debe ser un número entero entre 1 y 50",
      });
    }

    // Validar el formato del desplazamiento.
    if (
      typeof offset !== "string" ||
      !/^\d+$/.test(offset)
    ) {
      return res.status(400).json({
        error: "El offset debe ser un número entero mayor o igual a 0",
      });
    }

    const offsetNumber = Number(offset);

    // Validar el rango del desplazamiento.
    if (
      !Number.isSafeInteger(offsetNumber) ||
      offsetNumber < 0
    ) {
      return res.status(400).json({
        error: "El offset debe ser un número entero mayor o igual a 0",
      });
    }

    // Consultar los movimientos del usuario autenticado.
    const result = await getTransactions(req.userId, {
      operation,
      currency,
      limit: limitNumber,
      offset: offsetNumber,
    });

    return res.status(200).json(result);

  } catch (error) {
    console.error(error);

    return res.status(500).json({
      error: "Error interno del servidor",
    });
  }
}



