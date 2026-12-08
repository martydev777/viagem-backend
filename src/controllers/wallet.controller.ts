import { Response } from "express";                              // el tipo de la respuesta
import { AuthRequest } from "../middlewares/auth.middleware";    // el pedido con el userId del token
import { getWalletByUserId } from "../services/wallet.service";  // la función que busca los saldos

export async function getWallet(req: AuthRequest, res: Response) {
  try {
    const wallet = await getWalletByUserId(req.userId as string); // busca la billetera del usuario logueado

    if (!wallet) {                                                // si no tiene billetera
      return res.status(404).json({ error: "Billetera no encontrada" });
    }

    return res.status(200).json({ wallet });                      // devuelve la billetera con sus saldos
  } catch (error) {
    console.error(error);                                         // muestra el error en la terminal
    return res.status(500).json({ error: "Error interno del servidor" });
  }
}