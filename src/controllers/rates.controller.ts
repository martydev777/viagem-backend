import { Request, Response } from "express";                     // los tipos de pedido y respuesta
import { getRate, getPreview, CURRENCIES } from "../services/rates.service"; // tasas, vista previa y monedas válidas

// ==================== TASA ====================

export async function getRateController(req: Request, res: Response) {
  const from = String(req.query.from || "").toUpperCase();       // moneda de origen, en mayúscula
  const to = String(req.query.to || "").toUpperCase();           // moneda de destino, en mayúscula

  if (!CURRENCIES.includes(from) || !CURRENCIES.includes(to)) {  // si alguna no es ARS, USD o EUR
    return res.status(400).json({ error: "Las monedas válidas son ARS, USD y EUR" });
  }

  if (from === to) {                                             // si son la misma moneda
    return res.status(400).json({ error: "Elegí dos monedas distintas" });
  }

  try {
    const rate = await getRate(from, to);                        // busca la tasa
    return res.status(200).json(rate);                           // la devuelve
  } catch (error: any) {
    if (error.message === "RATES_UNAVAILABLE") {                 // si fallaron las dos APIs y no hay caché
      return res.status(503).json({ error: "No pudimos obtener la tasa de cambio. Probá de nuevo en unos minutos." });
    }
    console.error(error);                                        // cualquier otro error, a los logs
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}

// ==================== VISTA PREVIA ====================

export async function getPreviewController(req: Request, res: Response) {
  const from = String(req.query.from || "").toUpperCase();       // moneda de origen, en mayúscula
  const to = String(req.query.to || "").toUpperCase();           // moneda de destino, en mayúscula
  const rawAmount = String(req.query.amount || "");              // el monto tal como llegó, en texto
  const amount = Number(rawAmount);                              // el monto, pasado a número

  if (!CURRENCIES.includes(from) || !CURRENCIES.includes(to)) {  // si alguna no es ARS, USD o EUR
    return res.status(400).json({ error: "Las monedas válidas son ARS, USD y EUR" });
  }

  if (from === to) {                                             // si son la misma moneda
    return res.status(400).json({ error: "Elegí dos monedas distintas" });
  }

  if (!/^\d+(\.\d{1,2})?$/.test(rawAmount) || amount <= 0) {     // solo números, con hasta 2 decimales, mayores a 0
    return res.status(400).json({ error: "El monto tiene que ser mayor a 0 y tener hasta 2 decimales" });
  }

  try {
    const preview = await getPreview(from, to, amount);          // calcula la vista previa
    return res.status(200).json(preview);                        // la devuelve
  } catch (error: any) {
    if (error.message === "RATES_UNAVAILABLE") {                 // si no se pudo obtener la tasa
      return res.status(503).json({ error: "No pudimos obtener la tasa de cambio. Probá de nuevo en unos minutos." });
    }
    console.error(error);                                        // cualquier otro error, a los logs
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}