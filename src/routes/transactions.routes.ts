import { Router } from "express";
import { authMiddleware } from "../middlewares/auth.middleware";
import {
  createExchange,
  createTransfer,
  listTransactions,
} from "../controllers/transactions.controller";

const router = Router();

// ==================== HISTORIAL DE TRANSACCIONES ====================

/**
 * @swagger
 * /transactions:
 *   get:
 *     summary: Consultar el historial de transacciones
 *     description: Devuelve los movimientos del usuario autenticado, ordenados del más reciente al más antiguo, con filtros y paginación.
 *     tags: [Transactions]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: operation
 *         required: false
 *         description: Filtrar por tipo de operación.
 *         schema:
 *           type: string
 *           enum:
 *             - deposit
 *             - buy
 *             - sell
 *             - swap
 *             - transfer_sent
 *             - transfer_received
 *       - in: query
 *         name: currency
 *         required: false
 *         description: Filtrar por moneda de origen o destino.
 *         schema:
 *           type: string
 *           enum: [ARS, USD, EUR]
 *       - in: query
 *         name: limit
 *         required: false
 *         description: Cantidad máxima de movimientos por página.
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 20
 *       - in: query
 *         name: offset
 *         required: false
 *         description: Cantidad de movimientos que se deben omitir.
 *         schema:
 *           type: integer
 *           minimum: 0
 *           default: 0
 *     responses:
 *       200:
 *         description: Historial obtenido correctamente.
 *         content:
 *           application/json:
 *             example:
 *               transactions:
 *                 - id: "4afe2649-680f-4e42-83b6-9deb13603735"
 *                   operation: transfer_sent
 *                   from: USD
 *                   to: USD
 *                   amount: 100
 *                   converted: null
 *                   rate: null
 *                   createdAt: "2026-12-09T20:31:17.198Z"
 *                   transferId: "acb14144-8f58-42ea-8c79-041ef7c70134"
 *                   recipientEmail: legacy.test@example.com
 *                 - id: "b6f10000-0000-4000-8000-000000000001"
 *                   operation: deposit
 *                   from: null
 *                   to: USD
 *                   amount: 200
 *                   converted: 200
 *                   rate: null
 *                   createdAt: "2026-12-09T16:20:00.000Z"
 *               total: 2
 *       400:
 *         description: Filtros o parámetros de paginación inválidos.
 *       401:
 *         description: Usuario no autenticado.
 *       500:
 *         description: Error interno del servidor.
 */
router.get("/", authMiddleware, listTransactions);

// ==================== COMPRA, VENTA Y CONVERSIÓN ====================

/**
 * @swagger
 * /transactions:
 *   post:
 *     summary: Comprar, vender o convertir divisas
 *     description: Ejecuta una conversión entre ARS, USD y EUR, valida el saldo disponible y comprueba la tasa aceptada por el usuario en la vista previa.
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
 *               - from
 *               - to
 *               - amount
 *               - rate
 *             properties:
 *               from:
 *                 type: string
 *                 enum: [ARS, USD, EUR]
 *                 example: USD
 *               to:
 *                 type: string
 *                 enum: [ARS, USD, EUR]
 *                 example: EUR
 *               amount:
 *                 type: number
 *                 minimum: 0.01
 *                 multipleOf: 0.01
 *                 example: 100
 *               rate:
 *                 type: number
 *                 minimum: 0
 *                 exclusiveMinimum: true
 *                 example: 0.92048
 *     responses:
 *       201:
 *         description: Conversión realizada correctamente
 *         content:
 *           application/json:
 *             example:
 *               transaction:
 *                 id: "9c2e0000-0000-4000-8000-000000000001"
 *                 operation: swap
 *                 from: USD
 *                 to: EUR
 *                 amount: 100
 *                 converted: 92.05
 *                 rate: 0.92048
 *                 createdAt: "2026-12-09T16:20:05.000Z"
 *               balances:
 *                 - currency: USD
 *                   amount: 900
 *                 - currency: EUR
 *                   amount: 92.05
 *       400:
 *         description: Datos inválidos o saldo insuficiente
 *       401:
 *         description: Usuario no autenticado
 *       404:
 *         description: Billetera o saldo no encontrado
 *       409:
 *         description: La tasa cambió y requiere una nueva confirmación
 *         content:
 *           application/json:
 *             example:
 *               error: "La tasa cambió. Revisá la nueva vista previa y confirmá de nuevo."
 *               preview:
 *                 from: USD
 *                 to: EUR
 *                 rate: 0.921
 *                 source: frankfurter
 *                 updatedAt: "2026-12-09T16:30:00.000Z"
 *                 amount: 100
 *                 converted: 92.1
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
 *                 type: number
 *                 minimum: 0.01
 *                 multipleOf: 0.01
 *                 example: 100
 *     responses:
 *       201:
 *         description: Transferencia realizada correctamente
 *         content:
 *           application/json:
 *             example:
 *               transaction:
 *                 id: "4afe2649-680f-4e42-83b6-9deb13603735"
 *                 transferId: "acb14144-8f58-42ea-8c79-041ef7c70134"
 *                 operation: transfer_sent
 *                 recipientEmail: legacy.test@example.com
 *                 from: USD
 *                 to: USD
 *                 amount: 100
 *                 converted: null
 *                 rate: null
 *                 createdAt: "2026-12-09T20:31:17.198Z"
 *               balance:
 *                 currency: USD
 *                 amount: 830.83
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

