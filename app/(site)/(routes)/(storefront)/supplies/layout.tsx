import StoreCategoryBar from "@/app/components/store/storefront/store-category-bar";

export default function SuppliesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <StoreCategoryBar section="supplies" />
      {children}
    </>
  );
}
