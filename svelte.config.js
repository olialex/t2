// Las advertencias de accesibilidad (a11y_*) de Svelte rompen el build:
// una isla inaccesible no se publica.
export default {
  onwarn(warning, handler) {
    if (warning.code?.startsWith('a11y')) {
      throw new Error(`[a11y] ${warning.code}: ${warning.message}`);
    }
    handler?.(warning);
  },
};
