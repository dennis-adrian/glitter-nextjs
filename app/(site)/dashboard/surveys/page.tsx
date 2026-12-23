import type { Metadata } from "next";

import SurveyLinksManager from "@/app/components/surveys/admin/survey-links-manager";
import { listSurveyLinksForAdmin } from "@/app/lib/surveys/actions";

export const metadata: Metadata = { title: "Encuestas" };

/**
 * The `/survey/{slug}` links (docs/IMPLEMENTATION-comunicados.md §L8): each
 * one is a Glitter address that sends a visitor on to a form.
 */
export default async function SurveyLinksPage() {
  // A layout is not a boundary: the list turns away anyone but an admin.
  const links = await listSurveyLinksForAdmin();

  return (
    <div className="container p-4 md:p-6">
      <h1 className="mb-2 text-2xl font-bold" data-installed-title="">
        Encuestas
      </h1>
      <p className="mb-6 max-w-2xl text-sm text-muted-foreground">
        Cada enlace es una dirección de Glitter que lleva a un formulario de
        Google. Copiá la dirección y pegala en «Página de Glitter» del botón de
        un comunicado: así el correo no lleva enlaces a otros sitios.
      </p>
      <SurveyLinksManager links={links} />
    </div>
  );
}
