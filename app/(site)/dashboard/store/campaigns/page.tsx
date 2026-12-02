import Link from "next/link";

import CampaignList from "@/app/components/store/campaigns/campaign-list";
import { Button } from "@/app/components/ui/button";
import { fetchCampaigns } from "@/app/lib/store_campaigns/queries";

export default async function CampaignsPage() {
  const campaigns = await fetchCampaigns();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold md:text-3xl">Campañas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Temporadas de ofertas en la Tiendita, como Cyber Week: un anuncio,
            banners y una página con sus productos, entre dos fechas.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/store/campaigns/add">Nueva campaña</Link>
        </Button>
      </div>

      {campaigns.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          Todavía no hay campañas. Sin campañas, la tienda se ve como siempre.
        </p>
      ) : (
        <CampaignList campaigns={campaigns} now={new Date()} />
      )}
    </div>
  );
}
