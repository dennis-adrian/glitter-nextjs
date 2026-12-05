import Link from "next/link";

import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import {
  CAMPAIGN_STATUS_LABELS,
  campaignStatus,
  type CampaignWithCount,
} from "@/app/lib/store_campaigns/definitions";
import { campaignWindowLabel } from "@/app/lib/store_campaigns/labels";

function productsLabel(count: number) {
  if (count === 0) return "Sin productos";
  return count === 1 ? "1 producto" : `${count} productos`;
}

/** Every campaign with its state at `now`. */
export default function CampaignList({
  campaigns,
  now,
}: {
  campaigns: CampaignWithCount[];
  now: Date;
}) {
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {campaigns.map((campaign) => {
        const status = campaignStatus(campaign, now);
        return (
          <li
            key={campaign.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
          >
            <div className="min-w-0 flex-1 basis-56">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="min-w-0 wrap-anywhere font-medium">
                  {campaign.name}
                </h2>
                <Badge variant={status === "active" ? "default" : "outline"}>
                  {CAMPAIGN_STATUS_LABELS[status]}
                </Badge>
              </div>
              <p className="break-words text-sm text-muted-foreground">
                {campaignWindowLabel(campaign.startsAt, campaign.endsAt)}
              </p>
              <p className="text-sm text-muted-foreground">
                {productsLabel(campaign.productCount)}
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link
                href={`/dashboard/store/campaigns/${campaign.id}/edit`}
                aria-label={`Editar ${campaign.name}`}
              >
                Editar
              </Link>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
