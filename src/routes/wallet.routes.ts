import { Router } from "express";
import { authMiddleware } from "../middlewares/auth.middleware";
import { getWallet } from "../controllers/wallet.controller";
import { createDeposit } from "../controllers/transactions.controller";

const router = Router();

/**
 * @openapi
 * /wallet:
 *   get:
 *     tags:
 *       - Wallet
 *     summary: Devuelve la billetera y los saldos del usuario logueado
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Billetera con sus saldos.
 *       401:
 *         description: Falta el token o no es válido.
 *       404:
 *         description: El usuario no tiene billetera.
 */
router.get("/", authMiddleware, getWallet);

/**
 * @openapi
 * /wallet/deposit:
 *   post:
 *     tags:
 *       - Wallet
 *     summary: Recarga saldo en la billetera del usuario autenticado
 *     description: Actualiza el saldo y registra el depósito en una única transacción de base de datos.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - currency
 *               - amount
 *             properties:
 *               currency:
 *                 type: string
 *                 enum: [ARS, USD, EUR]
 *                 example: USD
 *               amount:
 *                 oneOf:
 *                   - type: string
 *                   - type: number
 *                 description: Importe positivo con hasta dos decimales.
 *                 example: "200.00"
 *     responses:
 *       201:
 *         description: Depósito realizado correctamente.
 *       400:
 *         description: Moneda o importe inválido.
 *       401:
 *         description: Token ausente o inválido.
 *       404:
 *         description: Billetera o saldo no encontrado.
 *       500:
 *         description: Error interno del servidor.
 */
router.post("/deposit", authMiddleware, createDeposit);

export default router;

