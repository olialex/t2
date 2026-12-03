import type { Category, CategoryNode } from './types.ts';

/** Construye el árbol (2 niveles). Una hija cuyo padre no existe/está inactivo pasa a primer nivel. */
export function buildTree(categories: Category[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>(categories.map((c) => [c.id, { ...c, children: [] }]));
  const roots: CategoryNode[] = [];
  for (const c of categories) {
    const node = nodes.get(c.id)!;
    const parent = c.parent_id ? nodes.get(c.parent_id) : undefined;
    if (parent && !parent.parent_id) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function findBySlug(tree: CategoryNode[], slug: string): { node: CategoryNode; parent: CategoryNode | null } | null {
  for (const root of tree) {
    if (root.slug === slug) return { node: root, parent: null };
    for (const child of root.children) if (child.slug === slug) return { node: child, parent: root };
  }
  return null;
}

/**
 * Slugs elegidos → ids a consultar. Elegir un padre incluye a todas sus hijas.
 * Devuelve [] si ningún slug existe (la consulta debe responder "sin resultados").
 */
export function expandSelection(tree: CategoryNode[], slugs: string[]): string[] {
  const ids = new Set<string>();
  for (const slug of slugs) {
    const hit = findBySlug(tree, slug);
    if (!hit) continue;
    ids.add(hit.node.id);
    for (const child of hit.node.children) ids.add(child.id);
  }
  return [...ids];
}

/** Suma conteos de productos: el conteo de un padre incluye el de sus hijas. */
export function withCounts(tree: CategoryNode[], counts: Array<{ id: string; count: number }>): Array<CategoryNode & { count: number; children: Array<CategoryNode & { count: number }> }> {
  const by = new Map(counts.map((c) => [c.id, Number(c.count) || 0]));
  return tree.map((root) => {
    const children = root.children.map((ch) => ({ ...ch, children: [], count: by.get(ch.id) ?? 0 }));
    const count = (by.get(root.id) ?? 0) + children.reduce((n, c) => n + c.count, 0);
    return { ...root, children, count };
  });
}

/** Migas: [padre?, categoría]. */
export function breadcrumb(tree: CategoryNode[], slug: string): CategoryNode[] {
  const hit = findBySlug(tree, slug);
  if (!hit) return [];
  return hit.parent ? [hit.parent, hit.node] : [hit.node];
}

/** Migas de una categoría por id: [padre?, categoría]. */
export function breadcrumbById(tree: CategoryNode[], id: string | null | undefined): CategoryNode[] {
  if (!id) return [];
  for (const root of tree) {
    if (root.id === id) return [root];
    const child = root.children.find((c) => c.id === id);
    if (child) return [root, child];
  }
  return [];
}
