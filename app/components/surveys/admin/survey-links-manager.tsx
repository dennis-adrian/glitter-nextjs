"use client";

import { PlusIcon } from "lucide-react";
import { useState } from "react";

import DeleteSurveyLinkDialog from "@/app/components/surveys/admin/delete-survey-link-dialog";
import SurveyLinkCard from "@/app/components/surveys/admin/survey-link-card";
import SurveyLinkDialog from "@/app/components/surveys/admin/survey-link-dialog";
import { Button } from "@/app/components/ui/button";
import type { SurveyLinkRow } from "@/app/lib/surveys/definitions";
import { SURVEY_DESTINATIONS } from "@/app/lib/surveys/destinations";

type Editing = { link: SurveyLinkRow | null } | null;

/** The list of survey links, with the dialogs that add, change and delete. */
export default function SurveyLinksManager({
  links,
}: {
  links: SurveyLinkRow[];
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<{
    id: number;
    slug: string;
  } | null>(null);

  return (
    <div className="grid max-w-2xl gap-4">
      <div>
        <Button
          type="button"
          className="w-full sm:w-auto"
          onClick={() => setEditing({ link: null })}
        >
          <PlusIcon className="mr-2 h-4 w-4" aria-hidden />
          Nuevo enlace
        </Button>
      </div>

      {links.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Todavía no hay enlaces de encuesta. Creá uno para usarlo en el botón
          de un comunicado.
        </p>
      ) : (
        <ul className="grid gap-3">
          {links.map((link) => (
            <SurveyLinkCard
              key={link.slug}
              link={link}
              onEdit={() => setEditing({ link })}
              onDelete={() => {
                if (link.id != null) {
                  setDeleting({ id: link.id, slug: link.slug });
                }
              }}
            />
          ))}
        </ul>
      )}

      <SurveyLinkDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        link={editing?.link ?? null}
      />
      <DeleteSurveyLinkDialog
        link={deleting}
        hasBuiltin={
          deleting !== null && Object.hasOwn(SURVEY_DESTINATIONS, deleting.slug)
        }
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
