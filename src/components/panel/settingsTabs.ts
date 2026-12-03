export const settingsTabs = (slug: string) => [
  { id: 'negocio', label: 'Negocio', href: `/panel/${slug}/ajustes/negocio` },
  { id: 'pagos', label: 'Pagos', href: `/panel/${slug}/ajustes/pagos` },
  { id: 'ubicaciones', label: 'Ubicaciones', href: `/panel/${slug}/ajustes/ubicaciones` },
  { id: 'filtros', label: 'Filtros', href: `/panel/${slug}/ajustes/filtros` },
  { id: 'equipo', label: 'Equipo', href: `/panel/${slug}/ajustes/equipo` },
  { id: 'asistente', label: 'Asistente', href: `/panel/${slug}/ajustes/asistente` },
];
export const appearanceTabs = (slug: string) => [
  { id: 'portada', label: 'Portada', href: `/panel/${slug}/apariencia/portada` },
  { id: 'estilo', label: 'Estilo', href: `/panel/${slug}/apariencia/estilo` },
  { id: 'secciones', label: 'Secciones', href: `/panel/${slug}/apariencia/secciones` },
  { id: 'textos', label: 'Textos', href: `/panel/${slug}/apariencia/textos` },
];
