import { Request, Response } from "express";                     // los tipos de pedido y respuesta
import { getRate, CURRENCIES } from "../services/rates.service"; // la función de tasas y las monedas válidas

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