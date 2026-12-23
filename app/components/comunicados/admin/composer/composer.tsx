"use client";

import { RotateCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  AudienceKindCard,
  VisitorAudienceCard,
} from "@/app/components/comunicados/admin/composer/audience-kind-card";
import ChannelsCard from "@/app/components/comunicados/admin/composer/channels-card";
import {
  type ComposerEnv,
  missingForSend,
} from "@/app/components/comunicados/admin/composer/composer-copy";
import ComposerHeader from "@/app/components/comunicados/admin/composer/composer-header";
import MessageCard from "@/app/components/comunicados/admin/composer/message-card";
import PreviewPanel, {
  type PreviewInput,
} from "@/app/components/comunicados/admin/composer/preview-panel";
import RecipientsCard, {
  type SourceKind,
} from "@/app/components/comunicados/admin/composer/recipients-card";
import SendPanel from "@/app/components/comunicados/admin/composer/send-panel";
import {
  type ComposerDraft,
  type ComposerFestivalOption,
  type ComposerFields,
  type ComposerListOption,
  type ComposerPerson,
  type ComposerSourceNames,
  type ComposerVisitorFestival,
  composerFieldsOf,
  draftFieldsOf,
} from "@/app/components/comunicados/admin/composer/types";
import { useDraftAutosave } from "@/app/components/comunicados/admin/composer/use-autosave";
import { useLiveResult } from "@/app/components/comunicados/admin/composer/use-live-result";
import type { ConfirmMode } from "@/app/components/comunicados/admin/send-confirm-copy";
import SendConfirmDialog from "@/app/components/comunicados/admin/send-confirm-dialog";
import { Banner } from "@/app/components/ui/banner";
import { Button } from "@/app/components/ui/button";
import {
  discardComunicadoDraftAction,
  previewComunicadoAudienceAction,
  previewVisitorAudienceAction,
  saveComunicadoDraftAction,
} from "@/app/lib/comunicados/actions";
import {
  type ComunicadoAudience,
  type ComunicadoVisitorScopeKind,
  isEmptyComunicadoAudience,
} from "@/app/lib/comunicados/definitions";
import {
  copyBannerText,
  SCHEDULE_DEVELOPMENT_REFUSAL,
} from "@/app/lib/comunicados/schedule-copy";
import { sendComunicadoTestAction } from "@/app/lib/comunicados/test-send";
import { announcementBlocksToText } from "@/app/lib/comunicados/text";

/** How long the live counts wait after the audience or a channel changes. */
const AUDIENCE_PREVIEW_DEBOUNCE_MS = 600;

type AudiencePreviewInput =
  | {
      kind: "users";
      audience: ComunicadoAudience;
      essential: boolean;
      sendEmail: boolean;
    }
  /** Visitors (§L): the whole scope (§L8), which the server checks again. */
  | {
      kind: "visitors";
      visitorScope: ComunicadoVisitorScopeKind;
      visitorFestivalId: number | null;
      visitorSurvey: boolean;
    };

function loadAudiencePreview(input: AudiencePreviewInput) {
  if (input.kind === "visitors") {
    return previewVisitorAudienceAction({
      visitorScope: input.visitorScope,
      visitorFestivalId: input.visitorFestivalId,
      visitorSurvey: input.visitorSurvey,
    });
  }
  return previewComunicadoAudienceAction({
    audience: input.audience,
    essential: input.essential,
    sendEmail: input.sendEmail,
  });
}

/** Every refusal of a count is worth asking again: the input is valid. */
function audiencePreviewFailed(
  result: Awaited<ReturnType<typeof loadAudiencePreview>>,
) {
  return !result.success;
}

export type ComunicadoComposerProps = {
  draft: ComposerDraft;
  festivals: ComposerFestivalOption[];
  lists: ComposerListOption[];
  /** For "Quienes hicieron check-in en un festival" (§L8). */
  visitorFestivals: ComposerVisitorFestival[];
  names: ComposerSourceNames;
  /** `notifications` is public for participants: the bell is open to all. */
  notificationsLaunched: boolean;
  pushLaunched: boolean;
  env: ComposerEnv;
  /** "Duplicar" opened this copy of the comunicado with this title (G6). */
  copiedFromTitle?: string | null;
};

/**
 * One page, no wizard (docs/IMPLEMENTATION-comunicados.md G4): the message,
 * who gets it and how on the left; what they will see, the test send,
 * "Programar…" and "Enviar…" on the right. Every change is saved a moment
 * later; only the confirm dialog (G5) sends it, or schedules it, to anyone
 * but the admin.
 */
export default function ComunicadoComposer({
  draft,
  festivals,
  lists,
  visitorFestivals,
  names: initialNames,
  notificationsLaunched,
  pushLaunched,
  env,
  copiedFromTitle = null,
}: ComunicadoComposerProps) {
  const router = useRouter();
  const [fields, setFields] = useState<ComposerFields>(() =>
    composerFieldsOf(draft),
  );
  const [names, setNames] = useState(initialNames);
  const [discarding, setDiscarding] = useState(false);
  const [testPending, startTest] = useTransition();
  const [confirmOpening, startConfirmOpening] = useTransition();
  /** "Enviar…" or "Programar…": one confirm dialog at a time. */
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>("send");
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** The version the dialog's numbers must be for: what this tab stored. */
  const [confirmVersion, setConfirmVersion] = useState<number | null>(null);
  const confirmBusy = confirmOpening || confirmOpen;
  /**
   * Sent or scheduled: the page turns into its report, or its scheduled
   * view; nothing here changes meanwhile.
   */
  const [sent, setSent] = useState(false);
  /**
   * An image is still uploading: the text holds it with no address, and a
   * send, a schedule or a test now would go without it.
   */
  const [uploading, setUploading] = useState(false);
  /** The same, for a save awaited before a dialog opens. */
  const uploadingRef = useRef(false);
  const onUploadingChange = useCallback((value: boolean) => {
    uploadingRef.current = value;
    setUploading(value);
  }, []);

  const autosave = useDraftAutosave({
    comunicadoId: draft.id,
    initialVersion: draft.version,
    fields: draftFieldsOf(fields),
    save: saveComunicadoDraftAction,
    // Back and Forward would bring this draft and the list as they opened.
    // Not after a discard: the autosave skips it then.
    onLeave: () => router.refresh(),
  });
  const { controller } = autosave;
  const blocked = autosave.status.kind === "blocked" ? autosave.status : null;
  const locked = blocked !== null || discarding || sent;

  const update = (patch: Partial<ComposerFields>) =>
    setFields((current) => ({ ...current, ...patch }));
  const updateAudience = (
    change: (audience: ComunicadoAudience) => ComunicadoAudience,
  ) =>
    setFields((current) => ({
      ...current,
      audience: change(current.audience),
    }));

  const text = announcementBlocksToText(fields.doc, { withUrls: false });
  // A comunicado to visitors is email only, never essential (§L).
  const visitors = fields.audienceKind === "visitors";
  const sendEmail = visitors ? true : fields.sendEmail;
  const sendPush = visitors ? false : fields.sendPush;
  const essential = visitors ? false : fields.essential;
  const audienceEmpty = !visitors && isEmptyComunicadoAudience(fields.audience);
  const visitorCheckin = fields.visitorScope === "festival_checkin";
  // A check-in audience with no festival is not counted at all: asking the
  // server would only be refused, and nothing may read as "everyone".
  const visitorFestivalMissing =
    visitors && visitorCheckin && fields.visitorFestivalId === null;

  const audienceAnswer = useLiveResult<
    AudiencePreviewInput,
    Awaited<ReturnType<typeof loadAudiencePreview>>
  >({
    input: visitors
      ? visitorFestivalMissing
        ? null
        : {
            kind: "visitors",
            visitorScope: fields.visitorScope,
            visitorFestivalId: visitorCheckin ? fields.visitorFestivalId : null,
            visitorSurvey: visitorCheckin && fields.visitorSurvey,
          }
      : audienceEmpty
        ? null
        : {
            kind: "users",
            audience: fields.audience,
            essential: fields.essential,
            sendEmail: fields.sendEmail,
          },
    load: loadAudiencePreview,
    delayMs: AUDIENCE_PREVIEW_DEBOUNCE_MS,
    failedWhen: audiencePreviewFailed,
  });
  const preview = audienceAnswer.result?.success
    ? audienceAnswer.result.preview
    : null;
  const previewError = !audienceAnswer.failed
    ? null
    : audienceAnswer.result?.success === false
      ? audienceAnswer.result.message
      : "No pudimos contar los destinatarios. Probá de nuevo.";

  const essentialFestival =
    essential && sendEmail && preview?.essentialAllowed.ok
      ? (preview.essentialAllowed.festival?.name ?? null)
      : null;
  const previewInput: PreviewInput = {
    title: fields.title,
    doc: fields.doc,
    actionLabel: fields.actionEnabled ? fields.actionLabel : null,
    actionPath: fields.actionEnabled ? fields.actionPath : null,
    previewText: fields.previewText.trim() || null,
    essentialFestivalName: essentialFestival,
  };

  const missing = missingForSend({
    title: fields.title,
    text,
    audienceEmpty,
    visitorFestivalMissing,
    action: {
      enabled: fields.actionEnabled,
      label: fields.actionLabel,
      path: fields.actionPath,
    },
    essential: { on: essential, reason: fields.essentialReason },
  });

  // Leaving the tab saves at once; closing it with something unsaved asks.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void controller.flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [controller]);

  useEffect(() => {
    // An image still uploading is not stored yet either.
    if ((!autosave.unsaved && !uploading) || discarding) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [autosave.unsaved, uploading, discarding]);

  function addPerson(person: ComposerPerson) {
    setNames((current) => ({
      ...current,
      people: { ...current.people, [person.id]: person },
    }));
    updateAudience((audience) =>
      audience.people.includes(person.id)
        ? audience
        : { ...audience, people: [...audience.people, person.id] },
    );
  }

  function removeSource(kind: SourceKind, id: number) {
    updateAudience((audience) => ({
      festivals:
        kind === "festival"
          ? audience.festivals.filter((current) => current !== id)
          : audience.festivals,
      lists:
        kind === "list"
          ? audience.lists.filter((current) => current !== id)
          : audience.lists,
      people:
        kind === "person"
          ? audience.people.filter((current) => current !== id)
          : audience.people,
    }));
  }

  function testSend() {
    startTest(async () => {
      // The test mails the stored draft, so what is on screen goes first.
      const flushed = await controller.flush();
      if (!flushed.ok) {
        toast.error(flushed.message);
        return;
      }
      // An image pasted while it saved is not in what was stored.
      if (uploadingRef.current) return;
      try {
        const result = await sendComunicadoTestAction(draft.id);
        if (result.success) toast.success(result.message);
        else toast.error(result.message);
      } catch (error) {
        console.error("Error sending a comunicado test", error);
        toast.error(
          "No pudimos enviarte la prueba. Intentá de nuevo en unos minutos.",
        );
      }
    });
  }

  /** "Enviar…" or "Programar…". */
  function openConfirm(mode: ConfirmMode) {
    setConfirmMode(mode);
    startConfirmOpening(async () => {
      // The dialog counts and sends, or schedules, the stored draft: what is
      // on screen goes first, and the version it is stored at is the one the
      // send or the schedule expects.
      const flushed = await controller.flush();
      if (!flushed.ok) {
        toast.error(flushed.message);
        return;
      }
      // An image pasted while it saved is not in what was stored.
      if (uploadingRef.current) return;
      setConfirmVersion(controller.storedVersion());
      setConfirmOpen(true);
    });
  }

  function markSent() {
    // No longer a draft: nothing saves again, and the refresh renders the
    // report, or the scheduled view, in this same page.
    controller.markSent();
    setSent(true);
    router.refresh();
  }

  async function discard(): Promise<boolean> {
    setDiscarding(true);
    // No save may reach a draft being deleted.
    const resume = await controller.pause();
    try {
      const result = await discardComunicadoDraftAction(draft.id);
      if (result.success) {
        // Gone: nothing to save on leaving, and the list is fresh already.
        controller.markDiscarded();
        toast.success(result.message);
        router.replace("/dashboard/communications");
        return true;
      }
      toast.error(result.message);
    } catch (error) {
      console.error("Error discarding a comunicado draft", error);
      toast.error("No se pudo descartar el borrador.");
    }
    resume();
    setDiscarding(false);
    return false;
  }

  return (
    <div className="space-y-4">
      <ComposerHeader
        status={autosave.status}
        onDiscard={discard}
        discarding={discarding}
      />

      {blocked && (
        <Banner variant="danger" title="Los cambios ya no se guardan">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{blocked.message}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => window.location.reload()}
            >
              <RotateCwIcon className="mr-1.5 h-4 w-4" aria-hidden />
              Recargar
            </Button>
          </div>
        </Banner>
      )}
      {copiedFromTitle !== null && (
        <Banner variant="info">{copyBannerText(copiedFromTitle)}</Banner>
      )}
      {draft.scheduleMissed && (
        <Banner variant="warning" title="No se envió a la hora programada">
          {draft.scheduleMissedDetail ??
            "La programación no se pudo enviar y quedó como borrador."}
        </Banner>
      )}
      {!notificationsLaunched && (
        <Banner variant="info">
          Las notificaciones de la app todavía no son públicas: por ahora a los
          participantes solo les llega el correo. Lo van a ver en la app cuando
          la campana se abra a todos.
        </Banner>
      )}
      {draft.audienceUnreadable && (
        <Banner variant="warning">
          No pudimos leer los destinatarios guardados. Elegilos de nuevo.
        </Banner>
      )}

      <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div
          className="min-w-0 space-y-4"
          // A field left is a pause in the writing: save it now.
          onBlurCapture={() => void controller.flush()}
        >
          <MessageCard
            title={fields.title}
            onTitleChange={(title) => update({ title })}
            initialDoc={draft.doc}
            onDocChange={(doc) => update({ doc })}
            textLength={text.length}
            previewText={fields.previewText}
            onPreviewTextChange={(previewText) => update({ previewText })}
            contentError={autosave.contentError}
            action={{
              enabled: fields.actionEnabled,
              label: fields.actionLabel,
              path: fields.actionPath,
            }}
            onActionChange={(action) =>
              update({
                actionEnabled: action.enabled,
                actionLabel: action.label,
                actionPath: action.path,
              })
            }
            onUploadingChange={onUploadingChange}
            disabled={locked}
          />
          <AudienceKindCard
            kind={fields.audienceKind}
            onChange={(audienceKind) => update({ audienceKind })}
            disabled={locked}
          />
          {visitors ? (
            <VisitorAudienceCard
              scope={{
                visitorScope: fields.visitorScope,
                visitorFestivalId: fields.visitorFestivalId,
                visitorSurvey: fields.visitorSurvey,
              }}
              festivals={visitorFestivals}
              onScopeChange={update}
              disabled={locked}
              preview={preview}
              previewStale={audienceAnswer.stale}
              previewError={previewError}
              onRetryPreview={audienceAnswer.retry}
              env={env}
            />
          ) : (
            <>
              <RecipientsCard
                audience={fields.audience}
                names={names}
                festivals={festivals}
                lists={lists}
                preview={preview}
                previewStale={audienceAnswer.stale}
                previewError={previewError}
                onRetryPreview={audienceAnswer.retry}
                env={env}
                onAddFestival={(festivalId) =>
                  updateAudience((audience) =>
                    audience.festivals.includes(festivalId)
                      ? audience
                      : {
                          ...audience,
                          festivals: [...audience.festivals, festivalId],
                        },
                  )
                }
                onAddList={(listId) =>
                  updateAudience((audience) =>
                    audience.lists.includes(listId)
                      ? audience
                      : { ...audience, lists: [...audience.lists, listId] },
                  )
                }
                onAddPerson={addPerson}
                onRemove={removeSource}
                disabled={locked}
              />
              <ChannelsCard
                sendEmail={fields.sendEmail}
                onSendEmailChange={(sendEmail) => update({ sendEmail })}
                sendPush={fields.sendPush}
                onSendPushChange={(sendPush) => update({ sendPush })}
                essential={fields.essential}
                onEssentialChange={(essential) => update({ essential })}
                essentialReason={fields.essentialReason}
                onEssentialReasonChange={(essentialReason) =>
                  update({ essentialReason })
                }
                preview={preview}
                pushLaunched={pushLaunched}
                disabled={locked}
              />
            </>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:sticky lg:top-0 lg:self-start">
          <PreviewPanel input={previewInput} sendPush={sendPush} />
          <SendPanel
            preview={preview}
            audienceEmpty={audienceEmpty}
            sendEmail={sendEmail}
            sendPush={sendPush}
            missing={missing}
            onTestSend={testSend}
            testPending={testPending}
            onSend={() => openConfirm("send")}
            sendPending={confirmBusy && confirmMode === "send"}
            onSchedule={() => openConfirm("schedule")}
            schedulePending={confirmBusy && confirmMode === "schedule"}
            scheduleDisabledReason={
              // Nothing would release it there (E1).
              env === "development" ? SCHEDULE_DEVELOPMENT_REFUSAL : null
            }
            uploading={uploading}
            disabled={locked}
          />
        </div>
      </div>

      <SendConfirmDialog
        comunicadoId={draft.id}
        mode={confirmMode}
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        knownVersion={confirmVersion}
        onBeforeSend={() => controller.pause()}
        onSent={markSent}
      />
    </div>
  );
}
