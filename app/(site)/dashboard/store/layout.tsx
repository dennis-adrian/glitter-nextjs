import StoreSectionTitle from "@/app/components/store/admin/store-section-title";
import StoreCategoryScopeSwitcher from "@/app/components/organisms/store/store-category-scope-switcher";

/**
 * The store's pages are reached from the sidebar's Tienda section and the
 * Tienda tab, so the layout adds no navigation of its own: only the store
 * section scope, on the pages whose data it filters.
 */
export default function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="container space-y-4 px-3 py-4 md:px-6 md:py-6">
      <StoreSectionTitle />

      <StoreCategoryScopeSwitcher />

      {children}
    </div>
  );
}
