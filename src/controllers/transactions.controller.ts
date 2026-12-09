import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.middleware";
import { deposit } from "../services/transactions.service";

const VALID_CURRENCIES = ["ARS", "USD", "EUR"];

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

