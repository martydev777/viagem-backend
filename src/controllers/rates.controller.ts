import { Request, Response } from "express";                     // los tipos de pedido y respuesta
import { getRate,getPreview, CURRENCIES } from "../services/rates.service"; // la función de tasas y las monedas válidas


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

export async function getPreviewController(req: Request, res: Response) {
  const from = String(req.query.from || "").toUpperCase();       // moneda de origen, en mayúscula
  const to = String(req.query.to || "").toUpperCase();           // moneda de destino, en mayúscula
  const amount = Number(req.query.amount);                       // el monto, pasado de texto a número

  if (!CURRENCIES.includes(from) || !CURRENCIES.includes(to)) {  // si alguna no es ARS, USD o EUR
    return res.status(400).json({ error: "Las monedas válidas son ARS, USD y EUR" });
  }

  if (from === to) {                                             // si son la misma moneda
    return res.status(400).json({ error: "Elegí dos monedas distintas" });
  }

  if (!Number.isFinite(amount) || amount <= 0) {                 // si no es un número o es 0 o negativo
    return res.status(400).json({ error: "El monto tiene que ser mayor a 0" });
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