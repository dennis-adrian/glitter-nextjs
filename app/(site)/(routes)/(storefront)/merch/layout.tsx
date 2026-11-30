import StoreCategoryBar from "@/app/components/store/storefront/store-category-bar";

export default function MerchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <StoreCategoryBar section="merch" />
      {children}
    </>
  );
}
