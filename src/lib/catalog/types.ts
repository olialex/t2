export interface Tenant {
  id: string;
  slug: string;
  name: string;
  status: string;
  rubro?: string | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  parent_id?: string | null;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

export interface ProductImage {
  product_id: string;
  path_full: string | null;
  path_thumb: string | null;
  alt: string | null;
  sort_order: number;
}

export interface BuyerField {
  name: string;
  kind: string; // text | select | radio | input
  options?: string[];
  required?: boolean;
  value?: string;
  swatch?: boolean;
  colors?: Record<string, string>;
  soldOut?: string[];
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price_usd: number | string;
  stock: number | null;
  is_featured: boolean;
  category_id: string | null;
  attributes: { fields?: BuyerField[] } | null;
  regular_price_usd: number | string | null;
  offer_percent: number | string | null;
  offer_ends_at: string | null;
  images?: ProductImage[];
}

export interface Collection {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
}

export interface OptionFacet {
  name: string;
  swatch: boolean;
  values: Array<{ value: string; count: number; color: string | null }>;
}

export interface Facets {
  ok: boolean;
  price: { min: number; max: number } | null;
  categories: Array<{ id: string; count: number }>;
  collections: Array<{ id: string; count: number }>;
  options: OptionFacet[];
}

export interface Filters {
  q: string;
  cats: string[];
  cols: string[];
  min: number | null;
  max: number | null;
  stock: boolean;
  show: string[];
  period: number | null;
  top: number | null;
  options: Record<string, string[]>;
  sort: string;
  page: number;
}

export interface SearchResult {
  products: Product[];
  total: number;
  page: number;
  pageSize: number;
}
