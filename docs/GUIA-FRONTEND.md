# Guía para editar el frente (HTML, CSS y JS) sin tocar la lógica

Está escrita para ti: sabes HTML/CSS/JS, no conoces Astro. Todo lo que necesitas saber cabe aquí.

---

## 1. Astro en 2 minutos

Un archivo `.astro` tiene dos partes:

```astro
---
// ① ARRIBA (entre las rayas): código que corre en el SERVIDOR. Trae datos, decide cosas.
const { product } = Astro.props;          // datos que le pasan
const precio = formatUsd(product.price);  // cálculos
---
<!-- ② ABAJO: el HTML. Lo de arriba se usa con llaves { } -->
<article class="card">
  <h3>{product.name}</h3>
  {precio && <p class="price">{precio}</p>}   <!-- "si existe, muéstralo" -->
  <ul>{items.map((i) => <li>{i}</li>)}</ul>   <!-- repetir -->
</article>
```

- **HTML y clases:** se editan igual que siempre.
- **Lo que va entre `---`:** no lo toques si no sabes qué hace (trae datos de la base).
- `<Header />`, `<Footer />`… son otros archivos `.astro` que se pegan aquí (se llaman *componentes*).
- `<script>` dentro de un `.astro` es JS normal del navegador (Astro lo empaqueta).
- **Svelte:** está instalado pero **no se usa en ningún archivo**. Todo el JS interactivo es TypeScript normal en `src/scripts/`. Puedes ignorar Svelte.

---

## 2. Cómo se conectan el panel y la tienda

```
PANEL  (/panel/<tienda>/…)                         TIENDA  (/t/<tienda>/…)
  páginas  src/pages/panel/[tenant]/*.astro          páginas  src/pages/t/[tenant]/*.astro
      │  formulario (POST)                               ▲  lee
      ▼                                                  │
  endpoint  src/pages/api/panel/*.ts  ──guarda──►  BASE DE DATOS (Supabase)
  (valida y limpia con src/lib/panel/*.ts)         tabla tenant_settings:
                                                     · theme   → color, esquinas, tarjeta, proporción de fotos
                                                     · content → portada, textos, secciones, filtros, ubicaciones…
                                                     · whatsapp, tasa…
                                                   tablas products, categories, orders…
                                                         │
                          src/lib/store/load.ts ◄────────┘  (lee todo junto y lo reparte)
                                    │
                                    ▼
                    src/layouts/StoreLayout.astro  →  componentes  →  CSS
```

Lo importante: **el panel no toca el HTML de la tienda**. Solo guarda *datos* (un color, un orden, un texto).
La tienda lee esos datos y los convierte en HTML + atributos (`data-card`, `data-ratio`, `data-radius`) y colores (`--color-brand`) en la etiqueta `<html>`.
El CSS reacciona a esos atributos. Por eso, para cambiar cómo se *ve* algo, casi siempre editas CSS.

**Ojo (por qué "no cambia al instante" en la tienda):** la tienda guarda en memoria la configuración 30 segundos
(`src/middleware.ts`) y, ya publicada, Cloudflare guarda las páginas 30 segundos más. Tras guardar en el panel, espera ~30–60 s o recarga con Ctrl+Shift+R.
En el panel, **Apariencia → Estilo** ya tiene vista previa en vivo (se mueve mientras eliges).

---

## 3. "Quiero cambiar…" → "edita este archivo"

### Tienda (lo que ve el cliente)
| Quiero cambiar | HTML (estructura) | CSS (aspecto) |
|---|---|---|
| Cabecera: logo, menú, buscador, carrito | `components/store/Header.astro` | `styles/components/header.css` |
| Barra de aviso de arriba | `components/store/Announcement.astro` | `styles/components/home.css` (`.announcement`) |
| Portada (hero) | `components/store/Hero.astro` | `styles/components/home.css` (`.hero…`) |
| Orden y secciones del inicio | `pages/t/[tenant]/index.astro` | `styles/components/home.css` |
| Tarjeta de producto | `components/store/ProductCard.astro` | `styles/components/card.css` |
| Cuadrícula de productos (columnas) | — | `styles/components/card.css` (`.grid`, al final) |
| Catálogo y filtros | `pages/t/[tenant]/catalogo.astro`, `components/store/FilterForm.astro` | `styles/components/catalog.css` |
| Página de producto | `pages/t/[tenant]/producto/[slug].astro` | `styles/components/product.css` |
| Carrito / pedido | `pages/t/[tenant]/carrito.astro`, `pedido/…` | `styles/components/cart.css` |
| Carrito lateral | `components/store/MiniCart.astro` | `styles/components/cart.css` (`.mini…`) |
| Pie de página | `components/store/Footer.astro` | `styles/components/footer.css` |
| Barra inferior en móvil | `components/store/BottomNav.astro` | `styles/components/bottomnav.css` |
| Botón del asistente | `components/store/AssistantFab.astro` | `styles/components/assistant.css` |
| Botones | — | `styles/components/button.css` |
| Detalles y efectos (hover, fondos teñidos) | — | `styles/components/polish.css` |
| Colores base, espacios, letra, esquinas | — | `styles/tokens.css` |
| Cuántas columnas tiene cada página | — | `styles/layout.css` (`.page`) |
| Estructura común (head, SEO, menú, pie) | `layouts/StoreLayout.astro` | — |

### Panel (lo que ve el dueño)
| Quiero cambiar | Archivo |
|---|---|
| Menú lateral / barra inferior del panel, estructura general | `layouts/PanelLayout.astro` |
| Todo el CSS del panel | `styles/components/panel.css` |
| Una pantalla concreta | `pages/panel/[tenant]/<nombre>.astro` (inicio, pedidos, inventario, productos/…, apariencia/…, ajustes/…, estadisticas) |
| Formulario de producto | `components/panel/ProductForm.astro` |

### JS del navegador (`src/scripts/`, TypeScript normal)
| Archivo | Qué hace | Dónde se carga |
|---|---|---|
| `store.ts` | botón "Agregar", contador del carrito, abre diálogos | toda la tienda (desde `StoreLayout`) |
| `search-suggest.ts` | sugerencias al escribir en el buscador | lo importa `store.ts` |
| `mini-cart.ts` | carrito lateral | lo importa `store.ts` |
| `track.ts` | estadísticas sin cookies | lo importa `store.ts` |
| `catalog-live.ts` | filtros y orden **en vivo** (sin recargar) | página del catálogo |
| `product.ts` | opciones, cantidad, zoom, barra de compra | página de producto |
| `cart-page.ts`, `order-page.ts` | carrito y pedido | sus páginas |
| `stock.ts`, `product-images.ts`, `product-form.ts`, `picker.ts`, `panel.ts` | panel | sus páginas |
| `assistant.ts` | chat del asistente (carga solo al abrirlo) | bajo demanda |

---

## 4. Qué puedes tocar sin miedo y qué no

- ✅ **Seguro:** el HTML de los `.astro` de `components/` y `pages/` (debajo de las rayas `---`), todo `styles/`, y los textos.
- ⚠️ **Con cuidado:** quitar una clase o un atributo `data-…` (algunos los usa el JS: busca el nombre en `src/scripts/` antes de borrarlo). Regla práctica: **si empieza con `data-`, no lo borres**.
- ⛔ **No tocar:** `src/lib/` (reglas y datos), `src/pages/api/` (guardado), `src/middleware.ts` (sesión y permisos), las migraciones.

Después de editar, corre `pnpm test`. Si algo se rompe, te lo dice (por ejemplo, avisa si usas un `@media (max-width…)`).

### Reglas de CSS del proyecto (los tests las vigilan)
1. **Primero móvil:** solo `@media (min-width: 480px | 768px | 1024px | 1280px)`.
2. **Capas por z-index con variables:** `z-index: var(--z-nav)` (no números sueltos).
3. **Nada de `100vh`:** usa `dvh` o `%`.
4. Los colores y espacios salen de `tokens.css` (`var(--color-brand)`, `var(--space-3)`…), así el tema de cada tienda funciona.
5. **El color de marca nunca se altera:** si necesitas un tono suave, usa `var(--color-brand-tint)` o `var(--color-brand-line)` (ver `polish.css`).

---

## 5. Recetas rápidas

**Cambiar el borde/sombra de las tarjetas:** `card.css`, regla `.card`.
**Cambiar cuántas columnas tiene la cuadrícula:** `card.css`, al final (`.grid`, 2 → 3 → 4).
**Hacer otra proporción de foto (por ejemplo 16:9):** `card.css` agrega `[data-ratio='16:9'] .card__media { aspect-ratio: 16 / 9; }`
y suma `'16:9'` en `RATIOS` de `src/lib/store/theme.ts` + un radio en `pages/panel/[tenant]/apariencia/estilo.astro`.
**Cambiar el aspecto de los botones:** `button.css`.
**Mover una sección del inicio:** hoy se ordena desde el panel (Apariencia → Secciones); su HTML está en `pages/t/[tenant]/index.astro`.
**Ver cambios al momento mientras editas:** `pnpm dev` recarga solo cuando guardas un archivo de `src/`.

---

## 6. Qué es "en vivo" hoy y qué no

| Función | Estado |
|---|---|
| Vista previa de color, esquinas, tarjeta y proporción (Apariencia → Estilo) | ✅ en vivo |
| Filtros y orden del catálogo | ✅ en vivo (sin recargar) |
| Sugerencias del buscador, carrito lateral | ✅ |
| Vista previa en vivo de **portada y textos** en el panel | ❌ aún no (hay que guardar y abrir la tienda) |
| Editor de bloques con arrastrar y soltar | ❌ aún no (la especificación está en `ESPECIFICACION-EDITOR.md` del proyecto anterior) |
