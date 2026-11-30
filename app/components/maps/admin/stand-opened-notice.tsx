"use client";

import { AlertTriangleIcon, BellRingIcon, Loader2Icon } from "lucide-react";
import { DateTime } from "luxon";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import {
  ChannelChoices,
  nextChannels,
} from "@/app/components/festivals/notice-channel-choices";
import { Button } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import {
  DrawerDialog,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogHeader,
  DrawerDialogTitle,
} from "@/app/components/ui/drawer-dialog";
import { Label } from "@/app/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/app/components/ui/radio-group";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import { actionErrorMessage } from "@/app/lib/errors/action-error";
import {
  type ReservationsOpenChannels,
  reservationsOpenChannelsProblem,
} from "@/app/lib/festivals/reservations-open-definitions";
import {
  fetchStandOpenedNoticePreview,
  type StandOpenedPreviewResult,
  sendStandOpenedNotice,
} from "@/app/lib/festivals/stand-opened-notice-actions";
import type { StandsAvailableAudience } from "@/app/lib/festivals/stands-available-reminders";
import {
  STANDS_AVAILABLE_CATEGORIES,
  STANDS_AVAILABLE_CATEGORY_LABELS,
} from "@/app/lib/notifications/kinds/stands-available";
import type { StandOpening } from "@/app/lib/stands/stand-openings";
import { cn } from "@/app/lib/utils";

type Preview = Extract<StandOpenedPreviewResult, { success: true }>["preview"];

const AUDIENCE_LABELS: Record<StandsAvailableAudience, string> = {
  terms_accepted: "Quienes aceptaron los términos",
  all_eligible: "Todos los participantes verificados que pueden reservar",
};

const PREVIEW_ERROR = "No se pudo calcular a quiénes se avisará.";
const SEND_ERROR =
  "No se pudo enviar el aviso. El cambio del espacio ya quedó guardado; podés intentarlo de nuevo.";

function people(count: number, one: string, many: string) {
  return `${count.toLocaleString("es-BO")} ${count === 1 ? one : many}`;
}

/** "a", "a y b", "a, b y c". */
function listJoin(parts: string[]) {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}`;
}

function ago(date: Date) {
  return (
    DateTime.fromJSDate(date).setLocale("es").toRelative() ?? "hace un momento"
  );
}

type PanelProps = {
  opening: StandOpening;
  /** The admin is done: notified, chose not to, or closed. */
  onDone: () => void;
  className?: string;
};

/**
 * Shown right after a stand save that opened a reservable stand, in a
 * festival whose reservations are open (the save said so). The change is
 * already saved; this only offers, unticked, to tell the participants who
 * can now reserve it. Nothing is sent until the admin ticks it, reviews who
 * it reaches and confirms.
 */
export function StandOpenedNoticePanel({
  opening,
  onDone,
  className,
}: PanelProps) {
  const radioId = useId();
  const checkboxId = useId();
  const [notify, setNotify] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [audience, setAudience] =
    useState<StandsAvailableAudience>("terms_accepted");
  const [channels, setChannels] = useState<ReservationsOpenChannels>({
    email: true,
    inApp: true,
    push: true,
  });
  const [sending, setSending] = useState(false);
  /** The tick the preview is for; an older answer is dropped. */
  const currentRequest = useRef<string | null>(null);
  /**
   * False once this panel is gone (its dialog closed, or replaced by a newer
   * save's): a send that answers afterwards must not close whatever the
   * dialog shows by then.
   */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const openedByCategory = STANDS_AVAILABLE_CATEGORIES.map((category) => ({
    category,
    labels: opening.stands
      .filter((stand) => stand.category === category)
      .map((stand) => stand.label),
  })).filter((row) => row.labels.length > 0);
  const channelsProblem = reservationsOpenChannelsProblem(channels);
  const selected = preview?.audiences[audience] ?? null;

  async function toggle(checked: boolean) {
    setNotify(checked);
    if (!checked) {
      currentRequest.current = null;
      setRequestId(null);
      return;
    }
    // One id per tick: a double click on "Avisar" is one send.
    const id = crypto.randomUUID();
    currentRequest.current = id;
    setRequestId(id);
    setPreview(null);
    setPreviewError(null);
    setAudience("terms_accepted");
    try {
      const result = await fetchStandOpenedNoticePreview({
        receipt: opening.receipt,
      });
      if (currentRequest.current !== id) return;
      if (result.success) {
        setPreview(result.preview);
        setChannels(result.preview.defaultChannels);
      } else {
        setPreviewError(result.message);
      }
    } catch (error) {
      if (currentRequest.current !== id) return;
      setPreviewError(actionErrorMessage(error, PREVIEW_ERROR));
    }
  }

  async function send() {
    if (!requestId || !preview) return;
    setSending(true);
    try {
      const result = await sendStandOpenedNotice({
        receipt: opening.receipt,
        requestId,
        audience,
        channels,
        acknowledgedCampaignIds: preview.recent.map((send) => send.campaignId),
      });
      if (!result.success) {
        toast.error(result.message);
        // Another reminder went out since the preview: show it, and let the
        // admin confirm again (nothing was written, so the id stays).
        const recent = result.recent;
        if (recent && mounted.current) {
          setPreview((current) => (current ? { ...current, recent } : current));
        }
        return;
      }
      if (result.alreadySent) {
        toast.info("Este aviso ya se había enviado.");
      } else {
        toast.success(
          `Aviso enviado a ${people(result.recipients, "participante", "participantes")}.`,
          {
            description:
              "Los correos y las notificaciones push salen en los próximos minutos.",
          },
        );
      }
      if (mounted.current) onDone();
    } catch (error) {
      toast.error(actionErrorMessage(error, SEND_ERROR));
    } finally {
      if (mounted.current) setSending(false);
    }
  }

  const canSend =
    notify &&
    !sending &&
    !!requestId &&
    !!selected &&
    selected.recipients > 0 &&
    channelsProblem === null;

  return (
    <div className={cn("grid min-w-0 gap-4", className)}>
      <div className="flex items-start gap-2 rounded-md border bg-muted/50 p-3 text-sm">
        <BellRingIcon
          className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <div className="min-w-0 space-y-1">
          <p className="font-medium">
            {opening.stands.length === 1
              ? "El espacio quedó disponible para reservar"
              : "Los espacios quedaron disponibles para reservar"}
          </p>
          <ul className="text-muted-foreground">
            {openedByCategory.map((row) => (
              <li key={row.category} className="break-words">
                {STANDS_AVAILABLE_CATEGORY_LABELS[row.category]}:{" "}
                {listJoin(row.labels)}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex items-start gap-3">
        <Checkbox
          id={checkboxId}
          checked={notify}
          disabled={sending}
          onCheckedChange={(checked) => toggle(checked === true)}
          className="mt-0.5"
        />
        <div className="min-w-0 space-y-0.5">
          <Label htmlFor={checkboxId} className="text-sm font-medium">
            Avisar a los participantes que pueden reservarlo
          </Label>
          <p className="text-xs text-muted-foreground">
            Opcional. Les llega que se habilitó un espacio de su categoría, sin
            prometer que siga libre.
          </p>
        </div>
      </div>

      {notify ? (
        <div className="grid min-w-0 gap-4">
          {previewError ? (
            <p className="text-sm text-destructive">{previewError}</p>
          ) : null}

          {preview && preview.recent.length > 0 ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
            >
              <AlertTriangleIcon
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden
              />
              <div className="min-w-0 space-y-1">
                {preview.recent.map((send) => (
                  <p key={send.campaignId} className="break-words">
                    Ya se avisó a{" "}
                    {listJoin(
                      send.categories.map(
                        (category) =>
                          STANDS_AVAILABLE_CATEGORY_LABELS[category],
                      ),
                    )}{" "}
                    {ago(send.createdAt)}
                    {send.sentByName ? ` (${send.sentByName})` : ""}
                    {send.trigger === "manual"
                      ? " con el recordatorio de espacios disponibles."
                      : "."}
                  </p>
                ))}
                <p className="text-xs">
                  Podés avisar de nuevo igual: quienes recibieron ese aviso
                  recibirán este también.
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="text-sm font-medium">Avisar a</p>
            <RadioGroup
              value={audience}
              onValueChange={(value) =>
                setAudience(value as StandsAvailableAudience)
              }
              disabled={sending}
            >
              {(["terms_accepted", "all_eligible"] as const).map((value) => (
                <div key={value} className="flex items-start gap-3">
                  <RadioGroupItem
                    value={value}
                    id={`${radioId}-${value}`}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor={`${radioId}-${value}`}
                    className="min-w-0 text-sm font-normal"
                  >
                    {AUDIENCE_LABELS[value]}
                    {previewError ? null : (
                      <span className="text-muted-foreground">
                        {" · "}
                        {preview ? (
                          people(
                            preview.audiences[value].recipients,
                            "persona",
                            "personas",
                          )
                        ) : (
                          <Loader2Icon
                            className="inline h-3.5 w-3.5 animate-spin"
                            aria-label="Calculando"
                          />
                        )}
                      </span>
                    )}
                  </Label>
                </div>
              ))}
            </RadioGroup>
            {selected && selected.recipients === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nadie de este grupo puede reservar estos espacios ahora: no se
                enviará nada.
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium">Avisar por</p>
            <ChannelChoices
              channels={channels}
              disabled={sending || !preview}
              onChange={(key, checked) =>
                setChannels(nextChannels(channels, key, checked))
              }
            />
            {channelsProblem ? (
              <p className="text-xs text-destructive">{channelsProblem}</p>
            ) : selected && channels.push ? (
              <p className="text-xs text-muted-foreground">
                {selected.withPush.toLocaleString("es-BO")} de ellos{" "}
                {selected.withPush === 1 ? "tiene" : "tienen"} las
                notificaciones push activadas.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={sending}
          onClick={onDone}
        >
          {notify ? "No avisar" : "Listo"}
        </Button>
        {notify ? (
          <Button type="button" wrap onClick={send} disabled={!canSend}>
            {sending ? (
              <Loader2Icon
                className="mr-2 h-4 w-4 shrink-0 animate-spin"
                aria-hidden
              />
            ) : null}
            {selected && selected.recipients > 0
              ? `Avisar a ${people(selected.recipients, "persona", "personas")}`
              : "Avisar"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The panel in its own dialog, for saves made outside a dialog of their own
 * (bulk actions, quick status, the map editor, subcategory limits). Opens
 * while `opening` is set; `onClose` clears it.
 */
export function StandOpenedNoticeDialog({
  opening,
  onClose,
}: {
  opening: StandOpening | null;
  onClose: () => void;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  return (
    <DrawerDialog
      isDesktop={isDesktop}
      open={opening !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DrawerDialogContent className="sm:max-w-md" isDesktop={isDesktop}>
        <DrawerDialogHeader isDesktop={isDesktop}>
          <DrawerDialogTitle isDesktop={isDesktop}>
            Cambio guardado
          </DrawerDialogTitle>
          <DrawerDialogDescription isDesktop={isDesktop}>
            ¿Querés avisar a quienes pueden reservarlo?
          </DrawerDialogDescription>
        </DrawerDialogHeader>
        {opening ? (
          <StandOpenedNoticePanel
            // A new save starts unticked.
            key={opening.receipt}
            opening={opening}
            onDone={onClose}
            className={
              isDesktop ? "" : "max-h-[70dvh] overflow-y-auto px-4 pb-4"
            }
          />
        ) : null}
      </DrawerDialogContent>
    </DrawerDialog>
  );
}
