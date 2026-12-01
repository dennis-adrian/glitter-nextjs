import CartSheet from "@/app/components/organisms/cart/cart-sheet";
import { CartProvider } from "@/app/components/providers/cart-provider";
import StoreSubheader from "@/app/components/organisms/store/store-subheader";
import CampaignStrip from "@/app/components/store/storefront/campaign-strip";
import StoreCategoryBar from "@/app/components/store/storefront/store-category-bar";
import { fetchCartItemCount } from "@/app/lib/cart/actions";
import { toStoreSearchProduct } from "@/app/lib/merch/store-search";
import { fetchProducts } from "@/app/lib/products/queries";
import { campaignPath } from "@/app/lib/store_campaigns/definitions";
import { fetchActiveCampaigns } from "@/app/lib/store_campaigns/queries";
import { resolveSectionClosure } from "@/app/lib/store_settings/closure";
import { getCurrentUserProfile } from "@/app/lib/users/helpers";

export default async function StoreLayoutShell({
  children,
}: {
  children: React.ReactNode;
}) {
  // Section open/closed gating happens per-section via <StoreSectionGate>; the
  // shell only provides shared chrome (cart + subheader) so visitors can still
  // reach an open section when another one is closed.
  // Side by side: the count resolves the caller itself and is 0 signed out.
  const [user, initialItemCount, merchClosure, campaigns] = await Promise.all([
    getCurrentUserProfile(),
    fetchCartItemCount(),
    resolveSectionClosure("merch"),
    fetchActiveCampaigns(),
  ]);
  // A closed Tiendita announces nothing. With several campaigns running, the
  // one that started last speaks.
  const announcing = merchClosure.closed
    ? undefined
    : campaigns.find((campaign) => campaign.announcementText);
  // The search looks through the merch catalog in the browser. A closed
  // Tiendita has nothing to offer, so it gets nothing to find.
  const searchProducts = merchClosure.closed
    ? []
    : (
        await fetchProducts("default", {
          visibleOnly: true,
          storeCategory: "merch",
        })
      ).map(toStoreSearchProduct);

  return (
    <CartProvider initialItemCount={initialItemCount} isAuthenticated={!!user}>
      {announcing?.announcementText && (
        <CampaignStrip
          text={announcing.announcementText}
          href={campaignPath(announcing.slug)}
        />
      )}
      <StoreSubheader
        searchProducts={searchProducts}
        categoryBar={
          // Each bar shows only on its own section's pages.
          <>
            <StoreCategoryBar section="merch" />
            <StoreCategoryBar section="supplies" />
          </>
        }
      />
      <CartSheet />
      {children}
    </CartProvider>
  );
}
