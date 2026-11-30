"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2Icon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import {
  Dropzone,
  type DropzoneUploadedFile,
} from "@/app/components/organisms/dropzone";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import {
  DrawerDialog,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogHeader,
  DrawerDialogTitle,
  DrawerDialogTrigger,
} from "@/app/components/ui/drawer-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/app/components/ui/form";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { Textarea } from "@/app/components/ui/textarea";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import { toastActionError } from "@/app/lib/errors/action-error";
import {
  adminAddParticipantImageProofs,
  adminDeleteParticipantImageProof,
  adminSaveParticipantTextProof,
} from "@/app/lib/festival_activites/admin-participant-actions";
import type {
  FestivalActivity,
  ParticipantWithUserAndProofs,
} from "@/app/lib/festivals/definitions";

type Proof = ParticipantWithUserAndProofs["proofs"][number];

type AdminProofEditorProps = {
  participationId: number;
  participantName: string;
  proofType: FestivalActivity["proofType"];
  materialLabel: string;
  proofs: Proof[];
};

/**
 * Staff add or correct a participant's proof — the promotion text, the
 * images, or both — whatever the upload deadline. What staff save is
 * approved.
 */
export default function AdminProofEditor({
  participationId,
  participantName,
  proofType,
  materialLabel,
  proofs,
}: AdminProofEditorProps) {
  const [open, setOpen] = useState(false);
  const [notifyParticipant, setNotifyParticipant] = useState(false);
  // Saves and deletions in flight. While any runs the dialog stays open, so
  // its completion (which may close the dialog) belongs to this visit.
  const [busyCount, setBusyCount] = useState(0);
  // The same count, current inside async completions.
  const busyRef = useRef(0);
  const trackBusy = (busy: boolean) => {
    busyRef.current = Math.max(0, busyRef.current + (busy ? 1 : -1));
    setBusyCount(busyRef.current);
  };
  const isDesktopNow = useMediaQuery("(min-width: 768px)");
  // Drawer or dialog is chosen when the editor opens and kept for the visit:
  // switching mid-visit (a rotated phone, a resized window) would remount
  // the content and lose a draft or an upload waiting to be retried.
  const [visitIsDesktop, setVisitIsDesktop] = useState<boolean | null>(null);
  const isDesktop = open ? (visitIsDesktop ?? isDesktopNow) : isDesktopNow;

  if (!proofType) return null;
  const allowsText = proofType === "text" || proofType === "both";
  const allowsImage = proofType === "image" || proofType === "both";

  const textProof = proofs.find((proof) => !proof.imageUrl);
  const imageProofs = proofs.filter((proof) => Boolean(proof.imageUrl));
  const hasProof =
    (allowsText && textProof != null) ||
    (allowsImage && imageProofs.length > 0);

  return (
    <DrawerDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busyCount > 0) return;
        setOpen(next);
        setVisitIsDesktop(next ? isDesktopNow : null);
        // Each visit decides afresh whether the participant hears about it.
        if (!next) setNotifyParticipant(false);
      }}
      isDesktop={isDesktop}
      // A swipe must not close the drawer mid-save either.
      dismissible={busyCount === 0}
    >
      <DrawerDialogTrigger isDesktop={isDesktop}>
        <Button variant="outline" size="sm" wrap className="px-2 text-xs">
          {hasProof ? (
            <PencilIcon className="w-3.5 h-3.5 mr-1 shrink-0" />
          ) : (
            <PlusIcon className="w-3.5 h-3.5 mr-1 shrink-0" />
          )}
          {hasProof ? `Editar ${materialLabel}` : `Agregar ${materialLabel}`}
        </Button>
      </DrawerDialogTrigger>
      <DrawerDialogContent
        isDesktop={isDesktop}
        className="max-w-lg max-h-[90dvh] overflow-y-auto"
      >
        <DrawerDialogHeader isDesktop={isDesktop}>
          <DrawerDialogTitle isDesktop={isDesktop} className="break-words">
            {hasProof ? "Editar" : "Agregar"} {materialLabel} de{" "}
            <span className="wrap-anywhere">{participantName}</span>
          </DrawerDialogTitle>
          <DrawerDialogDescription isDesktop={isDesktop}>
            Podés hacerlo aunque el plazo de carga ya haya terminado. Lo que
            guardes queda aprobado.
          </DrawerDialogDescription>
        </DrawerDialogHeader>
        <div
          className={`${isDesktop ? "" : "px-4 pb-6 overflow-y-auto"} flex flex-col gap-6 pt-2`}
        >
          <div className="flex items-start gap-3 rounded-md border p-3">
            <Checkbox
              id={`notify-participant-${participationId}`}
              className="mt-0.5"
              checked={notifyParticipant}
              onCheckedChange={(checked) =>
                setNotifyParticipant(checked === true)
              }
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label
                htmlFor={`notify-participant-${participationId}`}
                className="cursor-pointer"
              >
                Avisar al participante por correo
              </Label>
              <p className="text-xs text-muted-foreground">
                Un correo por cada guardado o carga de imágenes. Al guardar el
                texto incluye la promoción guardada; al subir imágenes dice
                cuántas se agregaron y enlaza a la actividad, sin adjuntarlas.
              </p>
            </div>
          </div>
          {allowsText && (
            <TextProofSection
              participationId={participationId}
              textProof={textProof}
              notifyParticipant={notifyParticipant}
              onBusyChange={trackBusy}
              onSaved={() => {
                // The save calling this is still counted. With an image
                // upload or deletion also running, the dialog stays open
                // for it to finish.
                if (busyRef.current > 1) return;
                setOpen(false);
                setVisitIsDesktop(null);
                setNotifyParticipant(false);
              }}
            />
          )}
          {allowsImage && (
            <ImageProofSection
              participationId={participationId}
              imageProofs={imageProofs}
              notifyParticipant={notifyParticipant}
              onBusyChange={trackBusy}
            />
          )}
        </div>
      </DrawerDialogContent>
    </DrawerDialog>
  );
}

const TextFormSchema = z.object({
  promoHighlight: z.string().trim().max(20, "Máximo 20 caracteres"),
  promoDescription: z
    .string()
    .trim()
    .min(1, "El detalle es requerido")
    .max(30, "Máximo 30 caracteres"),
  promoConditions: z.string().trim().max(80, "Máximo 80 caracteres"),
});

function TextProofSection({
  participationId,
  textProof,
  notifyParticipant,
  onBusyChange,
  onSaved,
}: {
  participationId: number;
  textProof: Proof | undefined;
  notifyParticipant: boolean;
  onBusyChange: (busy: boolean) => void;
  onSaved: () => void;
}) {
  const router = useRouter();
  const form = useForm({
    resolver: zodResolver(TextFormSchema),
    defaultValues: {
      promoHighlight: textProof?.promoHighlight ?? "",
      promoDescription: textProof?.promoDescription ?? "",
      promoConditions: textProof?.promoConditions ?? "",
    },
  });
  const promoHighlight =
    useWatch({ control: form.control, name: "promoHighlight" }) ?? "";
  const promoDescription =
    useWatch({ control: form.control, name: "promoDescription" }) ?? "";
  const promoConditions =
    useWatch({ control: form.control, name: "promoConditions" }) ?? "";

  const onSubmit = form.handleSubmit(async (data) => {
    onBusyChange(true);
    try {
      const result = await adminSaveParticipantTextProof(
        participationId,
        {
          promoHighlight: data.promoHighlight || undefined,
          promoDescription: data.promoDescription,
          promoConditions: data.promoConditions || undefined,
        },
        { notifyParticipant },
      );
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      if (result.emailFailed) toast.warning(result.message);
      else toast.success(result.message);
      onSaved();
      router.refresh();
    } catch (error) {
      toastActionError(
        error,
        "No se pudo guardar la promoción. Intentá nuevamente.",
      );
    } finally {
      onBusyChange(false);
    }
  });

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <h3 className="text-sm font-semibold">Texto de la promoción</h3>
        {/* Locked while saving: an edit made meanwhile would be lost when the
            save closes the editor. */}
        <fieldset
          disabled={form.formState.isSubmitting}
          className="flex min-w-0 flex-col gap-4"
        >
          <FormField
            control={form.control}
            name="promoHighlight"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-baseline justify-between gap-2">
                  <FormLabel>
                    Destacado{" "}
                    <span className="font-normal text-muted-foreground">
                      (opcional)
                    </span>
                  </FormLabel>
                  <span className="text-xs text-muted-foreground">
                    {promoHighlight.length}/20
                  </span>
                </div>
                <FormControl>
                  <Input maxLength={20} placeholder="Ej: 2x1, 10%" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="promoDescription"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-baseline justify-between gap-2">
                  <FormLabel>Detalle</FormLabel>
                  <span className="text-xs text-muted-foreground">
                    {promoDescription.length}/30
                  </span>
                </div>
                <FormControl>
                  <Input
                    maxLength={30}
                    placeholder="Ej: en stickers y llaveros"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="promoConditions"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-baseline justify-between gap-2">
                  <FormLabel>
                    Condiciones{" "}
                    <span className="font-normal text-muted-foreground">
                      (opcional)
                    </span>
                  </FormLabel>
                  <span className="text-xs text-muted-foreground">
                    {promoConditions.length}/80
                  </span>
                </div>
                <FormControl>
                  <Textarea
                    className="resize-none"
                    rows={3}
                    maxLength={80}
                    placeholder="Ej: hasta agotar stock"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </fieldset>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting
            ? "Guardando..."
            : textProof
              ? "Guardar cambios"
              : "Agregar promoción"}
        </Button>
      </form>
    </Form>
  );
}

function ImageProofSection({
  participationId,
  imageProofs,
  notifyParticipant,
  onBusyChange,
}: {
  participationId: number;
  imageProofs: Proof[];
  notifyParticipant: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // Uploaded to storage but not saved on the proof: kept to retry the save
  // without uploading the files again.
  const [unsaved, setUnsaved] = useState<DropzoneUploadedFile[]>([]);
  // Remounting the dropzone clears the files it already uploaded.
  const [dropzoneKey, setDropzoneKey] = useState(0);
  // An upload in progress counts as busy too, so the editor cannot close
  // between the upload and its save.
  const uploadingRef = useRef(false);
  const handleUploadingChange = (uploading: boolean) => {
    if (uploading === uploadingRef.current) return;
    uploadingRef.current = uploading;
    onBusyChange(uploading);
  };

  const save = async (files: DropzoneUploadedFile[]) => {
    setSaving(true);
    onBusyChange(true);
    // The upload is over; the dropzone unmounts now and may never say so.
    handleUploadingChange(false);
    try {
      const result = await adminAddParticipantImageProofs(
        participationId,
        files.map(({ imageUrl, receipt }) => ({ imageUrl, receipt })),
        { notifyParticipant },
      );
      if (!result.success) {
        toast.error(result.message);
        setUnsaved(files);
        return;
      }
      if (result.emailFailed) toast.warning(result.message);
      else toast.success(result.message);
      setUnsaved([]);
      setDropzoneKey((key) => key + 1);
      router.refresh();
    } catch (error) {
      setUnsaved(files);
      toastActionError(
        error,
        "No se pudo guardar la imagen. Intentá nuevamente.",
      );
    } finally {
      setSaving(false);
      onBusyChange(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">Imágenes</h3>
      {imageProofs.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {imageProofs.map((proof) => (
            <li
              key={proof.id}
              className="flex flex-col gap-1 rounded-md border p-1"
            >
              <a
                href={proof.imageUrl!}
                target="_blank"
                rel="noreferrer"
                className="relative block aspect-square overflow-hidden rounded"
              >
                <Image
                  src={proof.imageUrl!}
                  alt="Imagen de la prueba"
                  fill
                  sizes="160px"
                  className="object-cover"
                />
              </a>
              <DeleteImageButton
                proofId={proof.id}
                onBusyChange={onBusyChange}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Todavía no hay imágenes.
        </p>
      )}
      {saving ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon className="h-4 w-4 animate-spin" />
          Guardando…
        </p>
      ) : unsaved.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-md border border-dashed p-3">
          <p className="text-sm break-words">
            {unsaved.length === 1
              ? "La imagen se subió, pero no se guardó en la prueba."
              : `Las ${unsaved.length} imágenes se subieron, pero no se guardaron en la prueba.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => save(unsaved)}>
              Reintentar guardado
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setUnsaved([]);
                setDropzoneKey((key) => key + 1);
              }}
            >
              Descartar
            </Button>
          </div>
        </div>
      ) : (
        <Dropzone
          key={dropzoneKey}
          maxFiles={5}
          maxSize={4 * 1024 * 1024}
          accept={["image/*"]}
          onUploadComplete={save}
          onUploadingChange={handleUploadingChange}
        />
      )}
    </div>
  );
}

function DeleteImageButton({
  proofId,
  onBusyChange,
}: {
  proofId: number;
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-7 text-xs text-destructive"
      disabled={deleting}
      onClick={async () => {
        if (!window.confirm("¿Eliminar esta imagen?")) return;
        setDeleting(true);
        onBusyChange(true);
        try {
          const result = await adminDeleteParticipantImageProof(proofId);
          if (!result.success) {
            toast.error(result.message);
            return;
          }
          toast.success(result.message);
          router.refresh();
        } catch (error) {
          toastActionError(
            error,
            "No se pudo eliminar la imagen. Intentá nuevamente.",
          );
        } finally {
          setDeleting(false);
          onBusyChange(false);
        }
      }}
    >
      {deleting ? (
        <Loader2Icon className="h-3 w-3 animate-spin" />
      ) : (
        <Trash2Icon className="h-3 w-3 mr-1" />
      )}
      Eliminar
    </Button>
  );
}
