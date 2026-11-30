import type { Metadata } from "next";

import StoreProducts from "@/app/components/organisms/store-products";
import StoreSectionGate from "@/app/components/organisms/store/store-section-gate";
import StoreCategoryBar from "@/app/components/store/storefront/store-category-bar";
import SuppliesAccess from "@/app/components/store/storefront/supplies-access";

export const metadata: Metadata = {
  title: "Mercadito de Insumos",
};

export default function SuppliesPage() {
  return (
    <SuppliesAccess returnTo="/supplies">
      <StoreSectionGate section="supplies">
        <StoreCategoryBar section="supplies" />
        <div className="container px-3 py-6">
          <StoreProducts
            storeCategory="supplies"
            emptyTitle="Todavía no hay insumos disponibles"
            emptyDescription="Estamos preparando productos útiles para mejorar la presentación de tu stand."
          />
        </div>
      </StoreSectionGate>
    </SuppliesAccess>
  );
}
