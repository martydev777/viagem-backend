import "dotenv/config";
import { SESClient } from "@aws-sdk/client-ses";

// Cliente de Amazon SES.
// Las credenciales se obtienen de las variables de entorno.
const sesClient = new SESClient({
  region: process.env.AWS_REGION || "eu-north-1",
  maxAttempts: 3,
});

export default sesClient;

