// Configuración del servidor.
import express from "express";
import cors from "cors";
import healthRoutes from "./routes/health.routes";
import authRoutes from "./routes/auth.routes";
import swaggerUi from "swagger-ui-express";
import swaggerSpec from "./config/swagger";
import walletRoutes from "./routes/wallet.routes";
import ratesRoutes from "./routes/rates.routes";
import transactionsRoutes from "./routes/transactions.routes";
import chatRoutes from "./routes/chat.routes";

const app = express();

// Middlewares generales.
app.use(cors());
app.use(express.json());

// Rutas de la API.
app.use("/health", healthRoutes);
app.use("/auth", authRoutes);
app.use("/wallet", walletRoutes);
app.use("/rates", ratesRoutes);
app.use("/transactions", transactionsRoutes);
app.use("/chat", chatRoutes);

// Documentación Swagger.
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

export default app;

