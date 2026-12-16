import { Router } from "express";
import { createChatReply } from "../controllers/chat.controller";
import { authMiddleware } from "../middlewares/auth.middleware";
import { chatLimitMiddleware } from "../middlewares/chatLimit.middleware";

const router = Router();

/**
 * @openapi
 * /chat:
 *   post:
 *     tags: [Chat]
 *     summary: Preguntarle al asistente de Viagem
 *     description: Viagi responde dudas sobre la app y sobre la cuenta del usuario del token (saldos, últimos movimientos y tasas, solo lectura). No hace operaciones ni guarda la conversación.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [message]
 *             properties:
 *               message:
 *                 type: string
 *                 maxLength: 500
 *                 example: ¿Cómo compro dólares?
 *               history:
 *                 type: array
 *                 description: Mensajes anteriores, del más viejo al más nuevo. Se usan los últimos 6.
 *                 items:
 *                   type: object
 *                   required: [role, text]
 *                   properties:
 *                     role:
 *                       type: string
 *                       enum: [user, assistant]
 *                     text:
 *                       type: string
 *           example:
 *             message: ¿Cómo compro dólares?
 *             history:
 *               - role: user
 *                 text: Hola
 *               - role: assistant
 *                 text: ¡Hola! ¿En qué te ayudo?
 *     responses:
 *       200:
 *         description: La respuesta. Si la pregunta es ajena a Viagem, un mensaje fijo con outOfScope en true.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 reply:
 *                   type: string
 *                 outOfScope:
 *                   type: boolean
 *             example:
 *               reply: Andá a Operar, elegí pagar con ARS y recibir USD, y poné el monto.
 *               outOfScope: false
 *       400:
 *         description: Pregunta vacía o de más de 500 caracteres.
 *       401:
 *         description: Falta el token, es inválido o venció.
 *       429:
 *         description: Más de 20 preguntas en un minuto.
 *       503:
 *         description: No respondió ninguno de los proveedores de IA.
 */
router.post("/", authMiddleware, chatLimitMiddleware, createChatReply);

export default router;
