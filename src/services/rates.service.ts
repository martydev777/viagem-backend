import { calculateConversion } from "../utils/currency.utils";

// ==================== CONFIGURACIÓN ====================

export const CURRENCIES = ["ARS", "USD", "EUR"]; // las monedas que acepta Viagem

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos: la tasa guardada se usa directo
const MAX_STALE_MS = 60 * 60 * 1000; // 1 hora: lo más vieja que puede ser si fallan las dos APIs
const TIMEOUT_MS = 5000; // 5 segundos de espera por API antes de darla por caída

// ==================== CACHÉ ====================

interface CachedRate {
  rate: number;
  source: string;
  fetchedAt: number;
}

const cache = new Map<string, CachedRate>();

export function clearRatesCache() {
  cache.clear();
}

// ==================== API PRINCIPAL: FRANKFURTER ====================

async function fetchFromFrankfurter(
  from: string,
  to: string
): Promise<number> {
  const response = await fetch(
    `https://api.frankfurter.dev/v2/rate/${from}/${to}`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) }
  );

  if (!response.ok) {
    throw new Error(`Frankfurter respondió ${response.status}`);
  }

  const data = await response.json();

  if (!Number.isFinite(data.rate) || data.rate <= 0) {
    throw new Error("Frankfurter no devolvió una tasa válida");
  }

  return data.rate;
}

// ==================== API DE RESPALDO: EXCHANGERATE-API ====================

async function fetchFromExchangeRateApi(
  from: string,
  to: string
): Promise<number> {
  const response = await fetch(
    `https://open.er-api.com/v6/latest/${from}`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) }
  );

  if (!response.ok) {
    throw new Error(`ExchangeRate-API respondió ${response.status}`);
  }

  const data = await response.json();
  const rate = data.rates?.[to];

  if (
    data.result !== "success" ||
    !Number.isFinite(rate) ||
    rate <= 0
  ) {
    throw new Error("ExchangeRate-API no devolvió una tasa válida");
  }

  return rate;
}

// ==================== OBTENER LA TASA (EN ORDEN) ====================

export async function getRate(from: string, to: string) {
  const key = `${from}-${to}`;
  const cached = cache.get(key);
  const now = Date.now();

  // 1. Utilizar la tasa guardada si sigue vigente.
  if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
    return formatRate(from, to, cached);
  }

  let rate: number;
  let source: string;

  try {
    // 2. Intentar con la API principal.
    rate = await fetchFromFrankfurter(from, to);
    source = "frankfurter";

  } catch (principalError) {
    console.error(principalError);

    try {
      // 3. Intentar con la API de respaldo.
      rate = await fetchFromExchangeRateApi(from, to);
      source = "exchangerate-api";

    } catch (backupError) {
      console.error(backupError);

      // 4. Utilizar una tasa anterior si no supera una hora.
      if (cached && now - cached.fetchedAt < MAX_STALE_MS) {
        return formatRate(from, to, cached);
      }

      throw new Error("RATES_UNAVAILABLE");
    }
  }

  const entry = {
    rate,
    source,
    fetchedAt: now,
  };

  cache.set(key, entry);

  return formatRate(from, to, entry);
}

// ==================== FORMATO DE LA RESPUESTA ====================

function formatRate(
  from: string,
  to: string,
  entry: CachedRate
) {
  return {
    from,
    to,
    rate: entry.rate,
    source: entry.source,
    updatedAt: new Date(entry.fetchedAt).toISOString(),
  };
}

// ==================== VISTA PREVIA ====================

export async function getPreview(
  from: string,
  to: string,
  amount: number
) {
  const rateInfo = await getRate(from, to);

  // Utilizar el mismo cálculo decimal que las transacciones.
  const converted = Number(
    calculateConversion(String(amount), rateInfo.rate)
  );

  return {
    ...rateInfo,
    amount,
    converted,
  };
}

