import { notFound } from "next/navigation";

import CampaignForm from "@/app/components/store/campaigns/campaign-form";
import CampaignProducts from "@/app/components/store/campaigns/campaign-products";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";
import { fetchProducts } from "@/app/lib/products/queries";
import { discountsDuring } from "@/app/lib/store_campaigns/discounts";
import { fetchCampaignById } from "@/app/lib/store_campaigns/queries";

export default async function EditCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const campaignId = Number(id);
  if (!Number.isInteger(campaignId) || campaignId <= 0) notFound();
  const [campaign, categories, products] = await Promise.all([
    fetchCampaignById(campaignId),
    fetchProductCategories("merch"),
    // Every product, hidden ones and both stores: a member that was since
    // hidden or moved to Insumos is still a member, and has to show here to
    // be taken out.
    fetchProducts("default"),
  ]);
  if (!campaign) notFound();
  const memberIds = new Set(campaign.productIds);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold" data-installed-title="">
        Editar campaña
      </h1>
      <CampaignForm
        key={campaign.id}
        campaign={campaign}
        categories={categories.map(({ id, name }) => ({ id, name }))}
      />
      <CampaignProducts
        campaignId={campaign.id}
        products={products
          .filter((product) => memberIds.has(product.id))
          .map((product) => ({
            id: product.id,
            name: product.name,
            onSale: discountsDuring(product, campaign),
            hidden: !product.isVisible,
            movedToSupplies: product.storeCategory !== "merch",
          }))}
      />
    </div>
  );
}
