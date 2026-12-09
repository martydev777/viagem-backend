import { Router } from "express";
import { authMiddleware } from "../middlewares/auth.middleware";
import {
  createExchange,
  createTransfer,
} from "../controllers/transactions.controller";

const router = Router();

// ==================== COMPRA, VENTA Y CONVERSIÓN ====================

/**
 * @swagger
 * /transactions:
 *   post:
 *     summary: Comprar, vender o convertir divisas
 *     description: Ejecuta una conversión entre ARS, USD y EUR, valida el saldo disponible y comprueba la cotización aceptada por el usuario.
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - fromCurrency
 *               - toCurrency
 *               - amount
 *               - expectedConvertedAmount
 *             properties:
 *               fromCurrency:
 *                 type: string
 *                 enum: [ARS, USD, EUR]
 *                 example: USD
 *               toCurrency:
 *                 type: string
 *                 enum: [ARS, USD, EUR]
 *                 example: EUR
 *               amount:
 *                 oneOf:
 *                   - type: string
 *                   - type: number
 *                 example: "100.00"
 *               expectedConvertedAmount:
 *                 oneOf:
 *                   - type: string
 *                   - type: number
 *                 example: "92.05"
 *     responses:
 *       201:
 *         description: Conversión realizada correctamente
 *       400:
 *         description: Datos inválidos o saldo insuficiente
 *       401:
 *         description: Usuario no autenticado
 *       404:
 *         description: Billetera o saldo no encontrado
 *       409:
 *         description: La cotización cambió y requiere una nueva confirmación
 *       503:
 *         description: Tasas de cambio no disponibles
 *       500:
 *         description: Error interno del servidor
 */
router.post("/", authMiddleware, createExchange);

// ==================== TRANSFERENCIAS ENTRE USUARIOS ====================

/**
 * @swagger
 * /transactions/transfer:
 *   post:
 *     summary: Transferir dinero a otro usuario
 *     description: Transfiere dinero entre dos billeteras de Viagem mediante el correo electrónico del destinatario. Ambos movimientos se registran de forma atómica y comparten un identificador de transferencia.
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - recipientEmail
 *               - currency
 *               - amount
 *             properties:
 *               recipientEmail:
 *                 type: string
 *                 format: email
 *                 maxLength: 255
 *                 example: legacy.test@example.com
 *               currency:
 *                 type: string
 *                 enum: [ARS, USD, EUR]
 *                 example: USD
 *               amount:
 *                 oneOf:
 *                   - type: string
 *                   - type: number
 *                 example: "100.00"
 *     responses:
 *       201:
 *         description: Transferencia realizada correctamente
 *       400:
 *         description: Datos inválidos, saldo insuficiente o transferencia a uno mismo
 *       401:
 *         description: Usuario no autenticado
 *       404:
 *         description: Destinatario, billetera o saldo no encontrado
 *       500:
 *         description: Error interno del servidor
 */
router.post("/transfer", authMiddleware, createTransfer);

export default router;

