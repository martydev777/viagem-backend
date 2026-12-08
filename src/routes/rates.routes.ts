import { Router } from "express";                                // para crear las rutas
import { getRateController } from "../controllers/rates.controller"; // la función que responde

const router = Router();                                         // crea el grupo de rutas

/**
 * @openapi
 * /rates:
 *   get:
 *     tags:
 *       - Rates
 *     summary: Devuelve la tasa de cambio entre dos monedas
 *     parameters:
 *       - in: query
 *         name: from
 *         required: true
 *         schema:
 *           type: string
 *           enum: [ARS, USD, EUR]
 *         example: USD
 *       - in: query
 *         name: to
 *         required: true
 *         schema:
 *           type: string
 *           enum: [ARS, USD, EUR]
 *         example: ARS
 *     responses:
 *       200:
 *         description: La tasa, de qué API vino y cuándo se obtuvo.
 *       400:
 *         description: Monedas inválidas o iguales.
 *       503:
 *         description: No se pudo obtener la tasa.
 */
router.get("/", getRateController);                              // GET /rates?from=USD&to=ARS

export default router;                                           // la deja disponible para app.ts