import { Router } from "express";                                // para crear las rutas
import { authMiddleware } from "../middlewares/auth.middleware"; // el guardia que revisa el token
import { getWallet } from "../controllers/wallet.controller";    // la función que responde

const router = Router();                                         // crea el grupo de rutas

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
router.get("/", authMiddleware, getWallet);                      // GET /wallet, solo con token

export default router;                                           // la deja disponible para app.ts