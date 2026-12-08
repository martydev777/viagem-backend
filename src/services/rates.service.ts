// ==================== CONFIGURACIÓN ====================

export const CURRENCIES = ["ARS", "USD", "EUR"];                 // las monedas que acepta Viagem

const CACHE_TTL_MS = 10 * 60 * 1000;                             // 10 minutos: la tasa guardada se usa directo
const MAX_STALE_MS = 60 * 60 * 1000;                             // 1 hora: lo más vieja que puede ser si fallan las dos APIs
const TIMEOUT_MS = 5000;                                         // 5 segundos de espera por API antes de darla por caída

// ==================== CACHÉ ====================

interface CachedRate {                                           // lo que se guarda de cada par de monedas
  rate: number;                                                  // la tasa
  source: string;                                                // de qué API vino
  fetchedAt: number;                                             // cuándo se pidió (en milisegundos)
}

const cache = new Map<string, CachedRate>();                     // guarda una tasa por par, por ejemplo "USD-ARS"

export function clearRatesCache() {                              // vacía la caché (se usa en los tests)
  cache.clear();                                                 // borra todas las tasas guardadas
}

// ==================== API PRINCIPAL: FRANKFURTER ====================

async function fetchFromFrankfurter(from: string, to: string): Promise<number> {
  const response = await fetch(                                  // le pide la tasa a Frankfurter
    `https://api.frankfurter.dev/v2/rate/${from}/${to}`,         // por ejemplo /v2/rate/USD/ARS
    { signal: AbortSignal.timeout(TIMEOUT_MS) }                  // si tarda más de 5 segundos, la corta
  );
  if (!response.ok) {                                            // si respondió con error
    throw new Error(`Frankfurter respondió ${response.status}`); // la da por caída
  }
  const data = await response.json();                            // lee la respuesta
  if (typeof data.rate !== "number") {                           // si no trae la tasa como número
    throw new Error("Frankfurter no devolvió una tasa válida");  // también la da por caída
  }
  return data.rate;                                              // devuelve la tasa
}

// ==================== API DE RESPALDO: EXCHANGERATE-API ====================

async function fetchFromExchangeRateApi(from: string, to: string): Promise<number> {
  const apiKey = process.env.EXCHANGE_RATE_API_KEY;              // la clave guardada en el .env
  if (!apiKey) {                                                 // si no está configurada
    throw new Error("Falta EXCHANGE_RATE_API_KEY");              // no puede usar esta API
  }
  const response = await fetch(                                  // le pide la tasa a ExchangeRate-API
    `https://v6.exchangerate-api.com/v6/${apiKey}/pair/${from}/${to}`, // por ejemplo /pair/USD/ARS
    { signal: AbortSignal.timeout(TIMEOUT_MS) }                  // si tarda más de 5 segundos, la corta
  );
  if (!response.ok) {                                            // si respondió con error
    throw new Error(`ExchangeRate-API respondió ${response.status}`);
  }
  const data = await response.json();                            // lee la respuesta
  if (data.result !== "success" || typeof data.conversion_rate !== "number") { // si no salió bien
    throw new Error("ExchangeRate-API no devolvió una tasa válida");
  }
  return data.conversion_rate;                                   // devuelve la tasa
}

// ==================== OBTENER LA TASA (EN ORDEN) ====================

export async function getRate(from: string, to: string) {
  const key = `${from}-${to}`;                                   // el nombre del par en la caché
  const cached = cache.get(key);                                 // busca si ya hay una tasa guardada
  const now = Date.now();                                        // la hora actual, en milisegundos

  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {         // 1) guardada hace menos de 10 minutos
    return formatRate(from, to, cached);                         //    la devuelve sin llamar a ninguna API
  }

  let rate: number;                                              // acá va a quedar la tasa nueva
  let source: string;                                            // y de qué API vino

  try {
    rate = await fetchFromFrankfurter(from, to);                 // 2) intenta con la API principal
    source = "frankfurter";
  } catch (principalError) {
    console.error(principalError);                               //    si falla, lo anota en los logs
    try {
      rate = await fetchFromExchangeRateApi(from, to);           // 3) intenta con la de respaldo
      source = "exchangerate-api";
    } catch (backupError) {
      console.error(backupError);                                //    si también falla, lo anota
      if (cached && now - cached.fetchedAt < MAX_STALE_MS) {     // 4) si hay una guardada de menos de 1 hora
        return formatRate(from, to, cached);                     //    usa esa
      }
      throw new Error("RATES_UNAVAILABLE");                      //    si no, avisa que no hay tasa
    }
  }

  const entry = { rate, source, fetchedAt: now };                // arma la tasa nueva
  cache.set(key, entry);                                         // la guarda en la caché
  return formatRate(from, to, entry);                            // y la devuelve
}

// ==================== FORMATO DE LA RESPUESTA ====================

function formatRate(from: string, to: string, entry: CachedRate) {
  return {
    from,                                                        // moneda de origen
    to,                                                          // moneda de destino
    rate: entry.rate,                                            // cuánto vale 1 de origen en la de destino
    source: entry.source,                                        // de qué API vino
    updatedAt: new Date(entry.fetchedAt).toISOString(),          // cuándo se obtuvo
  };
}

// ==================== VISTA PREVIA ====================

export async function getPreview(from: string, to: string, amount: number) {
  const rateInfo = await getRate(from, to);                          // busca la tasa (con caché y respaldo)
  const converted = Math.round(amount * rateInfo.rate * 100) / 100;  // monto × tasa, redondeado a 2 decimales
  return {
    ...rateInfo,                                                     // from, to, rate, source y updatedAt
    amount,                                                          // el monto que quiere cambiar
    converted,                                                       // cuánto recibiría
  };
}