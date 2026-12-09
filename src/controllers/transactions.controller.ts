import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import {
  deposit,
  exchange,
  transfer,
} from "../services/transactions.service";

const VALID_CURRENCIES = ["ARS", "USD", "EUR"];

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
    if (
      typeof currency !== "string" ||
      !VALID_CURRENCIES.includes(currency)
    ) {
      return res.status(400).json({
        error: "La moneda debe ser ARS, USD o EUR",
      });
    }

    // Validar el tipo de importe.
    if (
      typeof amount !== "string" &&
      typeof amount !== "number"
    ) {
      return res.status(400).json({
        error: "El importe no es válido",
      });
    }

    const amountText = String(amount);

    // Validar formato, precisión e importe positivo.
    if (
      !/^\d{1,16}(\.\d{1,2})?$/.test(amountText) ||
      Number(amountText) <= 0
    ) {
      return res.status(400).json({
        error: "El importe debe ser positivo y tener hasta dos decimales",
      });
    }

    // Ejecutar el depósito.
    const result = await deposit(
      req.userId,
      currency,
      amountText
    );

    return res.status(201).json(result);

  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "WALLET_NOT_FOUND") {
        return res.status(404).json({
          error: "Billetera no encontrada",
        });
      }

      if (error.message === "BALANCE_NOT_FOUND") {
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
      fromCurrency,
      toCurrency,
      amount,
      expectedConvertedAmount,
    } = req.body ?? {};

    // Validar la autenticación.
    if (!req.userId) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    // Validar las monedas.
    if (
      typeof fromCurrency !== "string" ||
      typeof toCurrency !== "string" ||
      !VALID_CURRENCIES.includes(fromCurrency) ||
      !VALID_CURRENCIES.includes(toCurrency)
    ) {
      return res.status(400).json({
        error: "Las monedas deben ser ARS, USD o EUR",
      });
    }

    // Las monedas deben ser diferentes.
    if (fromCurrency === toCurrency) {
      return res.status(400).json({
        error: "Las monedas de origen y destino deben ser diferentes",
      });
    }

    // Validar el tipo de importe.
    if (
      typeof amount !== "string" &&
      typeof amount !== "number"
    ) {
      return res.status(400).json({
        error: "El importe no es válido",
      });
    }

    const amountText = String(amount);

    // Validar formato, precisión e importe positivo.
    if (
      !/^\d{1,16}(\.\d{1,2})?$/.test(amountText) ||
      Number(amountText) <= 0
    ) {
      return res.status(400).json({
        error: "El importe debe ser positivo y tener hasta dos decimales",
      });
    }

    // Validar el importe esperado de la vista previa.
    if (
      typeof expectedConvertedAmount !== "string" &&
      typeof expectedConvertedAmount !== "number"
    ) {
      return res.status(400).json({
        error: "Debés indicar el importe convertido de la vista previa",
      });
    }

    const expectedAmountText = String(expectedConvertedAmount);

    if (
      !/^\d{1,16}(\.\d{1,2})?$/.test(expectedAmountText) ||
      Number(expectedAmountText) <= 0
    ) {
      return res.status(400).json({
        error: "El importe esperado debe ser positivo y tener hasta dos decimales",
      });
    }

    // Ejecutar la conversión.
    const result = await exchange(
      req.userId,
      fromCurrency,
      toCurrency,
      amountText,
      expectedAmountText
    );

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
            error: "Saldo insuficiente",
          });

        case "INVALID_CONVERTED_AMOUNT":
          return res.status(400).json({
            error: "El importe convertido es demasiado pequeño",
          });

        case "RATE_CHANGED":
          return res.status(409).json({
            error: "La cotización cambió. Confirmá nuevamente la operación",
            preview: (error as Error & { preview?: unknown }).preview,
          });

        case "RATES_UNAVAILABLE":
          return res.status(503).json({
            error: "Las tasas de cambio no están disponibles temporalmente",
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
    if (
      typeof currency !== "string" ||
      !VALID_CURRENCIES.includes(currency)
    ) {
      return res.status(400).json({
        error: "La moneda debe ser ARS, USD o EUR",
      });
    }

    // Validar el tipo de importe.
    if (
      typeof amount !== "string" &&
      typeof amount !== "number"
    ) {
      return res.status(400).json({
        error: "El importe no es válido",
      });
    }

    const amountText = String(amount);

    // Validar formato, precisión e importe positivo.
    if (
      !/^\d{1,16}(\.\d{1,2})?$/.test(amountText) ||
      Number(amountText) <= 0
    ) {
      return res.status(400).json({
        error: "El importe debe ser positivo y tener hasta dos decimales",
      });
    }

    // Ejecutar la transferencia.
    const result = await transfer(
      req.userId,
      normalizedEmail,
      currency,
      amountText
    );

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
            error: "Saldo insuficiente",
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

