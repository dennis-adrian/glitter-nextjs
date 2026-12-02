"use client";

import { usePathname } from "next/navigation";

/**
 * Store pages that open straight onto their content. The others (resumen,
 * colecciones, combos, alquileres, categorías, vitrina) title themselves.
 */
const TITLES: Record<string, string> = {
  "/dashboard/store/orders": "Pedidos",
  "/dashboard/store/payments": "Pagos",
  "/dashboard/store/products": "Productos",
  "/dashboard/store/settings": "Configuración de la tienda",
};

export default function StoreSectionTitle() {
  const title = TITLES[usePathname()];
  if (!title) return null;

  return <h1 className="text-2xl font-semibold md:text-3xl">{title}</h1>;
}
