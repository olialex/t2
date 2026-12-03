// Breakpoints compartidos. CSS usa estos mismos valores literales (mobile-first, solo min-width).
// tests/css-breakpoints.test.ts verifica que ningún CSS use otro valor.
export const BREAKPOINTS = { sm: 480, md: 768, lg: 1024, xl: 1280 } as const;
export type BreakpointName = keyof typeof BREAKPOINTS;
export const mq = (name: BreakpointName): string => `(min-width: ${BREAKPOINTS[name]}px)`;
