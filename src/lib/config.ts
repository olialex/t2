// Único lugar donde vive el nombre de la marca (aún sin decidir).
export const BRAND_NAME = 'MiCatálogo';
export const DEFAULT_LOCALE = 'es-VE';
export const DEFAULT_COUNTRY_CODE = '58'; // Venezuela

// Interruptores de funciones que se activan por partes (se pasan a true cuando existen).
export const FEATURES = {
  cart: true, // carrito y checkout (Parte 2)
  about: false, // Parte 2: página "Nosotros"
} as const;
