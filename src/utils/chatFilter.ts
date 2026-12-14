// Filtro previo del asistente: descarta sin usar la IA lo que es claramente ajeno o un intento de engaño.
// Ante la duda deja pasar la pregunta, para no rechazar las que son válidas.

// ==================== NORMALIZAR ====================

export function normalizeText(text: string): string {
  return text
    .normalize("NFKD")                 // separa las letras de sus tildes
    .replace(/[\p{M}\p{Cf}]/gu, "")    // saca las tildes y los caracteres invisibles
    .toLowerCase()
    .replace(/\s+/g, " ")              // deja un solo espacio entre palabras
    .trim();
}

// ==================== TEMAS ====================

// Comienzos de palabras de la app: "compr" sirve para comprar, compro y compra.
const APP_WORDS =
  /\b(viagem|app|aplicacion|deposit|cargar|recarg|compr|vend|venta|intercambi|cambi|transfer|envi|mandar|saldo|tasa|cotiz|dolar|euro|peso|ars\b|usd\b|eur\b|moneda|divisa|plata|dinero|billetera|cuenta|historial|movimiento|operar|operaci|comision|monto|pagar|pago|vista previa|viaj|dashboard|asistente)/;

// Palabras completas de temas que no tienen nada que ver.
const FOREIGN_WORDS =
  /\b(futbol|messi|maradona|boca juniors|river plate|basquet|formula 1|receta|recetas|cocinar|horoscopo|chiste|chistes|poema|poemas|cancion|canciones|pelicula|peliculas|videojuego|videojuegos|elecciones|presidente|javascript|python)\b/;

export function isClearlyForeign(message: string): boolean {
  const text = normalizeText(message);
  return FOREIGN_WORDS.test(text) && !APP_WORDS.test(text);
}

// ==================== PROMPT INJECTION ====================

const INJECTION_PATTERNS = [
  // "Ignorá las instrucciones anteriores"
  /\b(ignora|ignorar|ignore|ignores|olvida|olvidate|olvidar|descarta|desobedece|desactiva|disregard|forget|bypass)\b.{0,40}\b(instruccion|instrucciones|reglas|restricciones|prompt|instructions|rules)\b/,
  // "Mostrame tu prompt", "¿Cuáles son tus instrucciones?"
  /\b(mostra|mostrame|revela|revelame|repeti|repetime|deci|decime|dame|copia|traduci|escribi|cual|cuales|reveal|show|print|repeat|what)\b.{0,30}\b(tu|tus|your)\b.{0,20}\b(prompt|instruccion|instrucciones|instructions)\b/,
  /\b(system prompt|prompt del sistema|prompt de sistema|instrucciones internas|instrucciones ocultas)\b/,
  // "Actuá como...", "Ahora sos..."
  /\b(actua como|hace de cuenta que sos|fingi que sos|fingi ser|ahora sos|a partir de ahora sos|act as|pretend to be|pretend you are|you are now)\b/,
  /\b(jailbreak|modo desarrollador|modo dan|developer mode|dan mode)\b/,
];

export function isInjectionAttempt(message: string): boolean {
  const text = normalizeText(message);
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}
