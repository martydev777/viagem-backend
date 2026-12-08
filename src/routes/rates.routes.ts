import { Router } from "express";                                // para crear las rutas
import { getRateController,  getPreviewController } from "../controllers/rates.controller"; // la función que responde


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

/**
 * @openapi
 * /rates/preview:
 *   get:
 *     tags:
 *       - Rates
 *     summary: Calcula cuánto recibiría el usuario, sin guardar nada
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
 *       - in: query
 *         name: amount
 *         required: true
 *         schema:
 *           type: number
 *         example: 100
 *     responses:
 *       200:
 *         description: La tasa, el monto y cuánto recibiría.
 *       400:
 *         description: Monedas inválidas o iguales, o monto inválido.
 *       503:
 *         description: No se pudo obtener la tasa.
 */
router.get("/preview", getPreviewController);                    // GET /rates/preview?from=USD&to=ARS&amount=100