// Carrito en el navegador. localStorage puede fallar (modo privado, bloqueado): se cae a memoria.
import { emptyCart, parseCart, type CartState } from './cart.ts';

const memory = new Map<string, string>();
const keyFor = (slug: string): string => `cart:${slug}`;

export function loadCart(slug: string): CartState {
  try {
    return parseCart(localStorage.getItem(keyFor(slug)) ?? memory.get(keyFor(slug)));
  } catch {
    return parseCart(memory.get(keyFor(slug))) ?? emptyCart();
  }
}

export function saveCart(slug: string, state: CartState): void {
  const raw = JSON.stringify(state);
  try {
    localStorage.setItem(keyFor(slug), raw);
  } catch {
    memory.set(keyFor(slug), raw);
  }
  window.dispatchEvent(new CustomEvent('cart:change'));
}

/** Avisa cuando el carrito cambia aquí o en otra pestaña. */
export function onCartChange(slug: string, fn: (state: CartState) => void): void {
  window.addEventListener('cart:change', () => fn(loadCart(slug)));
  window.addEventListener('storage', (e) => { if (e.key === keyFor(slug)) fn(loadCart(slug)); });
}
