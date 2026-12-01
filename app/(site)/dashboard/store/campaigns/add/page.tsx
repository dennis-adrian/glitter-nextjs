import CampaignForm from "@/app/components/store/campaigns/campaign-form";
import { fetchProductCategories } from "@/app/lib/product_categories/queries";

export default async function AddCampaignPage() {
  const categories = await fetchProductCategories("merch");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold" data-installed-title="">
        Nueva campaña
      </h1>
      <CampaignForm
        categories={categories.map(({ id, name }) => ({ id, name }))}
      />
    </div>
  );
}
