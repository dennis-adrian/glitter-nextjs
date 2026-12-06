"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { type Resolver, useForm } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import SelectInput from "@/app/components/form/fields/select";
import TextInput from "@/app/components/form/fields/text";
import MentorshipConfirmDialog from "@/app/components/mentorship/admin/mentorship-confirm-dialog";
import SubmitButton from "@/app/components/simple-submit-button";
import { buttonVariants } from "@/app/components/ui/button";
import { Card, CardContent, CardFooter } from "@/app/components/ui/card";
import { Form } from "@/app/components/ui/form";
import { toastActionError } from "@/app/lib/errors/action-error";
import { saveMentorshipCall } from "@/app/lib/mentorship/admin-actions";
import {
  MENTORSHIP_ADMIN_PATH,
  mentorshipCallAdminPath,
  type MentorshipAdminCall,
} from "@/app/lib/mentorship/admin-definitions";
import {
  MENTORSHIP_CALL_MAX_PLACES,
  MENTORSHIP_CALL_TITLE_MAX_LENGTH,
  MENTORSHIP_REVIEW_COPY,
  type MentorshipCallInput,
  mentorshipCallInputSchema,
  mentorshipLaPazDay,
} from "@/app/lib/mentorship/review";

/** The select's value for "no festival yet": Radix has no empty item. */
const NO_FESTIVAL = "none";

/** The form's fields, as the inputs hold them. */
type FormValues = {
  callId?: number;
  title: string;
  places: number | string;
  opensOn: string;
  closesOn: string;
  resultsOn: string;
  confirmBy: string;
  /** A festival's id, or NO_FESTIVAL. */
  targetFestivalId: string;
};
type Output = z.output<typeof mentorshipCallInputSchema>;

/** The form's starting values: the saved round, on La Paz's calendar. */
export function mentorshipCallFormDefaults(
  call: MentorshipAdminCall | null,
): FormValues {
  return {
    ...(call ? { callId: call.id } : {}),
    title: call?.title ?? "",
    places: call?.places ?? 1,
    opensOn: call ? mentorshipLaPazDay(call.applicationsOpenAt) : "",
    closesOn: call ? mentorshipLaPazDay(call.applicationsCloseAt) : "",
    resultsOn: call?.resultsOn ?? "",
    confirmBy: call?.confirmBy ?? "",
    targetFestivalId: call?.targetFestivalId
      ? String(call.targetFestivalId)
      : NO_FESTIVAL,
  };
}

/** What the action receives: the select's "none" is no festival. */
function toInput(
  values: FormValues,
  confirmedWarnings: string[] | null,
): MentorshipCallInput {
  return {
    ...values,
    targetFestivalId:
      values.targetFestivalId === NO_FESTIVAL ? "" : values.targetFestivalId,
    confirmedWarnings,
  };
}

const actionResolver = zodResolver(mentorshipCallInputSchema);

/** The action's own schema, reading the select's "none" as no festival. */
const resolver: Resolver<FormValues, unknown, Output> = (
  values,
  context,
  options,
) =>
  actionResolver(
    toInput(values, null),
    context,
    options as never,
  ) as ReturnType<Resolver<FormValues, unknown, Output>>;

/**
 * A round's setup: title, places, the days it receives applications, when
 * results are told, the deadline to confirm and the festival it leads to.
 * The same form creates a round (`call` null) and edits one. An edit that
 * changes what applicants were already told asks before it saves.
 */
export default function MentorshipCallForm({
  call,
  festivals,
}: {
  call: MentorshipAdminCall | null;
  festivals: { id: number; name: string }[];
}) {
  const router = useRouter();
  const isNew = call === null;
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const form = useForm<FormValues, unknown, Output>({
    resolver,
    defaultValues: mentorshipCallFormDefaults(call),
  });

  const save = async (confirmedWarnings: string[] | null) => {
    try {
      // The action parses the raw strings itself, on La Paz's calendar.
      const result = await saveMentorshipCall(
        toInput(form.getValues(), confirmedWarnings),
      );
      if (result.success) {
        toast.success(result.message);
        if (isNew && result.callId) {
          router.push(mentorshipCallAdminPath(result.callId));
        } else {
          router.refresh();
        }
        return;
      }
      if (result.warnings) {
        setWarnings(result.warnings);
        return;
      }
      toast.error(result.message);
    } catch (error) {
      toastActionError(error, MENTORSHIP_REVIEW_COPY.genericError);
    }
  };

  return (
    <Card role="region" aria-labelledby="mentorship-call-form-title">
      <Form {...form}>
        <form
          className="min-w-0"
          onSubmit={form.handleSubmit(() => save(null))}
          noValidate
        >
          <h2 id="mentorship-call-form-title" className="sr-only">
            Datos de la convocatoria
          </h2>
          <CardContent className="grid min-w-0 items-start gap-4 p-4 md:grid-cols-2 md:p-6">
            <div className="min-w-0 md:col-span-2">
              <TextInput
                label="Título"
                name="title"
                placeholder="Programa de Apadrinamiento 2028"
                maxLength={MENTORSHIP_CALL_TITLE_MAX_LENGTH}
                className="min-w-0"
                required
              />
            </div>
            <div className="min-w-0">
              <TextInput
                label="Abre el"
                name="opensOn"
                type="date"
                description="Recibe postulaciones desde las 00:00 de ese día, hora de Bolivia."
                className="min-w-0"
                required
              />
            </div>
            <div className="min-w-0">
              <TextInput
                label="Cierra el"
                name="closesOn"
                type="date"
                description="Es el último día para postular: cierra a las 23:59, hora de Bolivia."
                className="min-w-0"
                required
              />
            </div>
            <div className="min-w-0">
              <TextInput
                label="Cupos"
                name="places"
                type="number"
                inputMode="numeric"
                min={1}
                max={MENTORSHIP_CALL_MAX_PLACES}
                step={1}
                description="A cuántas personas se selecciona. La página, las bases y los correos lo dicen con este número."
                className="min-w-0"
                required
              />
            </div>
            <div className="min-w-0">
              <TextInput
                label="Resultados el"
                name="resultsOn"
                type="date"
                description="El día en que se avisa el resultado por correo a todas las personas que postularon."
                className="min-w-0"
                required
              />
            </div>
            <div className="min-w-0">
              <TextInput
                label="Fecha límite para confirmar"
                name="confirmBy"
                type="date"
                description="El correo a las personas seleccionadas les pide confirmar hasta este día. Podés dejarla vacía por ahora: ese correo no se envía sin ella."
                className="min-w-0"
              />
            </div>
            <SelectInput
              className="min-w-0"
              formControl={form.control}
              name="targetFestivalId"
              label="Festival"
              options={[
                { value: NO_FESTIVAL, label: "Todavía sin definir" },
                ...festivals.map((festival) => ({
                  value: String(festival.id),
                  label: festival.name,
                })),
              ]}
            />
          </CardContent>
          <CardFooter className="flex min-w-0 flex-wrap gap-2 p-4 pt-0 md:p-6 md:pt-0">
            <SubmitButton
              className="min-h-11 sm:w-auto md:min-h-10"
              wrap
              disabled={form.formState.isSubmitting || isConfirming}
              loading={isConfirming}
              loadingLabel="Guardando..."
              label={isNew ? "Crear convocatoria" : "Guardar cambios"}
              submittingLabel="Guardando..."
            />
            <Link
              href={
                call ? mentorshipCallAdminPath(call.id) : MENTORSHIP_ADMIN_PATH
              }
              className={buttonVariants({
                variant: "outline",
                wrap: true,
                className: "min-h-11 w-full sm:w-auto md:min-h-10",
              })}
            >
              Cancelar
            </Link>
          </CardFooter>
        </form>
      </Form>

      <MentorshipConfirmDialog
        open={warnings !== null}
        onOpenChange={(open) => {
          if (!open) setWarnings(null);
        }}
        title="¿Guardar estos cambios?"
        warnings={warnings ?? []}
        confirmLabel="Guardar igual"
        onConfirm={async () => {
          const accepted = warnings;
          setWarnings(null);
          setIsConfirming(true);
          // Exactly what was read: if it changed, the new warnings come back.
          await save(accepted);
          setIsConfirming(false);
        }}
      />
    </Card>
  );
}
