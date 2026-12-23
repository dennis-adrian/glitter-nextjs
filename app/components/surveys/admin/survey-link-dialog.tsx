"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import TextInput from "@/app/components/form/fields/text";
import SubmitButton from "@/app/components/simple-submit-button";
import { Button } from "@/app/components/ui/button";
import {
  DrawerDialog,
  DrawerDialogClose,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogFooter,
  DrawerDialogHeader,
  DrawerDialogTitle,
} from "@/app/components/ui/drawer-dialog";
import { Form } from "@/app/components/ui/form";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import { toastActionError } from "@/app/lib/errors/action-error";
import {
  createSurveyLink,
  updateSurveyLinkUrl,
} from "@/app/lib/surveys/actions";
import {
  SurveyLinkFormSchema,
  type SurveyLinkRow,
} from "@/app/lib/surveys/definitions";
import { surveyPath } from "@/app/lib/surveys/destinations";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The link being changed, or null for a new one. Its slug is fixed: a
   * stored link is updated, and one that only exists in code gets a stored
   * link of the same slug, which replaces it.
   */
  link: Pick<SurveyLinkRow, "id" | "slug" | "url"> | null;
};

/** Adds a survey link, or points an existing one at another form. */
export default function SurveyLinkDialog({ open, onOpenChange, link }: Props) {
  const router = useRouter();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const form = useForm({
    resolver: zodResolver(SurveyLinkFormSchema),
    defaultValues: { slug: link?.slug ?? "", url: link?.url ?? "" },
  });
  const { reset } = form;

  useEffect(() => {
    if (open) reset({ slug: link?.slug ?? "", url: link?.url ?? "" });
  }, [open, link?.slug, link?.url, reset]);

  const slug = useWatch({ control: form.control, name: "slug" }).trim();
  const saving = form.formState.isSubmitting;

  /**
   * Nothing closes the dialog while a save is in flight: the manager would
   * open another link in this same dialog, and the first save's answer
   * would then close it and throw away what was typed for the second.
   */
  function requestOpenChange(next: boolean) {
    if (!next && saving) return;
    onOpenChange(next);
  }

  const action = form.handleSubmit(async (data) => {
    try {
      const result =
        link?.id != null
          ? await updateSurveyLinkUrl({ id: link.id, url: data.url })
          : await createSurveyLink(data);
      if (!result.success) {
        if (result.field) {
          form.setError(result.field, { message: result.message });
        } else {
          toast.error(result.message);
        }
        return;
      }
      toast.success(result.message);
      onOpenChange(false);
      router.refresh();
    } catch (error) {
      toastActionError(error, "No pudimos guardar el cambio. Probá de nuevo.");
    }
  });

  return (
    <DrawerDialog
      isDesktop={isDesktop}
      open={open}
      onOpenChange={requestOpenChange}
      dismissible={!saving}
    >
      <DrawerDialogContent isDesktop={isDesktop} className="sm:max-w-md">
        <DrawerDialogHeader isDesktop={isDesktop}>
          <DrawerDialogTitle isDesktop={isDesktop}>
            {link ? "Cambiar formulario" : "Nuevo enlace de encuesta"}
          </DrawerDialogTitle>
          <DrawerDialogDescription
            isDesktop={isDesktop}
            className="wrap-anywhere"
          >
            {link
              ? `${surveyPath(link.slug)} va a llevar al formulario que pegues acá, también desde los correos ya enviados.`
              : "Elegí un nombre corto y pegá el enlace del formulario de Google."}
          </DrawerDialogDescription>
        </DrawerDialogHeader>
        <div className={isDesktop ? "" : "px-4"}>
          <Form {...form}>
            <form onSubmit={action} className="grid gap-4">
              {link ? null : (
                <TextInput
                  name="slug"
                  label="Nombre del enlace"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="calurosa-navidad-2026"
                  description={
                    slug
                      ? `Queda como ${surveyPath(slug)}. No se puede cambiar después.`
                      : "Minúsculas, números y guiones. No se puede cambiar después."
                  }
                />
              )}
              <TextInput
                name="url"
                label="Enlace del formulario"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://docs.google.com/forms/…"
                description="Copialo desde «Enviar» en Google Forms."
              />
              <SubmitButton
                disabled={saving}
                loading={saving}
                label={link ? "Guardar" : "Crear enlace"}
              />
            </form>
          </Form>
        </div>
        {isDesktop ? null : (
          <DrawerDialogFooter isDesktop={isDesktop} className="pt-2">
            <DrawerDialogClose isDesktop={isDesktop}>
              <Button variant="outline" className="w-full" disabled={saving}>
                Cancelar
              </Button>
            </DrawerDialogClose>
          </DrawerDialogFooter>
        )}
      </DrawerDialogContent>
    </DrawerDialog>
  );
}
