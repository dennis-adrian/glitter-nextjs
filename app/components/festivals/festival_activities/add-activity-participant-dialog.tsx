"use client";

import { Loader2Icon, SearchIcon, UserPlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useDebouncedCallback } from "use-debounce";

import { Avatar, AvatarImage } from "@/app/components/ui/avatar";
import { Button } from "@/app/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import { Input } from "@/app/components/ui/input";
import { Label } from "@/app/components/ui/label";
import { toastActionError } from "@/app/lib/errors/action-error";
import {
  adminEnrollActivityParticipant,
  searchActivityEnrollmentCandidates,
  type ActivityEnrollmentCandidate,
} from "@/app/lib/festival_activites/admin-participant-actions";
import { getCategoryLabel } from "@/app/lib/maps/helpers";
import { getProfileStatusLabel } from "@/app/lib/users/utils";
import { cn } from "@/app/lib/utils";

const MIN_SEARCH_LENGTH = 2;

export type AddParticipantVariant = {
  id: number;
  label: string;
  category: ActivityEnrollmentCandidate["category"] | null;
  activeCount: number;
  /** Waitlist invitations to this variant open at render: who, and until when (ms). */
  reservations: { userId: number; expiresAt: number }[];
  participationLimit: number | null;
};

function categoryLabel(category: ActivityEnrollmentCandidate["category"]) {
  return category === "none" ? "Sin categoría" : getCategoryLabel(category);
}

function candidateName(candidate: ActivityEnrollmentCandidate) {
  const fullName = [candidate.firstName, candidate.lastName]
    .filter(Boolean)
    .join(" ");
  return candidate.displayName || fullName || candidate.email;
}

/** Why the candidate cannot be added at all, whatever the variant. */
function candidateBlocker(candidate: ActivityEnrollmentCandidate) {
  if (candidate.participation === "active") return "Ya está inscrito";
  if (candidate.participation === "removed") {
    return "Fue removido; restauralo desde la revisión";
  }
  if (candidate.status !== "verified") {
    return `Perfil ${getProfileStatusLabel(candidate.status).toLowerCase()}`;
  }
  return null;
}

/**
 * Why the variant has no seat for the candidate, as the server decides:
 * active participants plus other people's open invitations fill it.
 */
function variantFullReason(
  variant: AddParticipantVariant,
  candidate: ActivityEnrollmentCandidate,
  now: number,
): string | null {
  const limit = variant.participationLimit;
  if (limit == null || limit <= 0) return null;
  if (variant.activeCount >= limit) return "Sin cupos";
  // An invitation that lapsed since the page loaded holds nothing any more.
  const reserved = variant.reservations.filter(
    (r) => r.userId !== candidate.id && r.expiresAt > now,
  ).length;
  return variant.activeCount + reserved >= limit
    ? "Cupos reservados para la lista de espera"
    : null;
}

/**
 * `exactCategory` for best stand, whose variants are one per category: a
 * variant with no category takes nobody there, as the server decides.
 */
function variantAccepts(
  variant: AddParticipantVariant,
  candidate: ActivityEnrollmentCandidate,
  exactCategory: boolean,
) {
  if (variant.category === null) return !exactCategory;
  return variant.category === candidate.category;
}

/**
 * Lets staff enrol a participant in a variant themselves, also after the
 * registration window closed. The server keeps every other enrolment rule
 * (category, free seats, one participation per activity) and says which one
 * failed.
 */
export default function AddActivityParticipantDialog({
  activityId,
  variants,
  exactCategory = false,
}: {
  activityId: number;
  variants: AddParticipantVariant[];
  /** Best stand: only a variant of the person's own category takes them. */
  exactCategory?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [candidates, setCandidates] = useState<ActivityEnrollmentCandidate[]>(
    [],
  );
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [target, setTarget] = useState<ActivityEnrollmentCandidate | null>(
    null,
  );
  const [detailId, setDetailId] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const searchRun = useRef(0);
  // The instant seat availability was last judged at: on opening, on picking
  // someone, and every 30 seconds while a pick is on screen, so invitations
  // lapse from the count as they expire.
  const [checkedAt, setCheckedAt] = useState(0);
  useEffect(() => {
    if (!open || !target) return;
    const timer = setInterval(() => {
      setCheckedAt(Date.now());
      // An invitation that lapsed may have gone to the next waiter: reload
      // the counts too rather than count its seat as free.
      router.refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [open, target, router]);

  function reset() {
    searchRun.current += 1;
    search.cancel();
    setTerm("");
    setCandidates([]);
    setSearching(false);
    setSearchFailed(false);
    setTarget(null);
    setDetailId(null);
  }

  const search = useDebouncedCallback(async (query: string, run: number) => {
    if (run !== searchRun.current) return;
    if (query.trim().length < MIN_SEARCH_LENGTH) {
      setCandidates([]);
      setSearching(false);
      return;
    }
    try {
      const rows = await searchActivityEnrollmentCandidates(activityId, query);
      if (run === searchRun.current) {
        setCandidates(rows);
        setSearchFailed(false);
      }
    } catch (error) {
      console.error("Error searching activity enrollment candidates", error);
      if (run === searchRun.current) {
        setCandidates([]);
        setSearchFailed(true);
      }
    } finally {
      if (run === searchRun.current) setSearching(false);
    }
  }, 300);

  function runSearch(value: string) {
    setSearchFailed(false);
    setSearching(value.trim().length >= MIN_SEARCH_LENGTH);
    search(value, ++searchRun.current);
  }

  function choose(candidate: ActivityEnrollmentCandidate) {
    const now = Date.now();
    setCheckedAt(now);
    // Fresh seat counts for the picker; the server checks again on submit.
    router.refresh();
    setTarget(candidate);
    // Preselect the only compatible variant, but only when it has room.
    const compatible = variants.filter((v) =>
      variantAccepts(v, candidate, exactCategory),
    );
    setDetailId(
      compatible.length === 1 &&
        variantFullReason(compatible[0], candidate, now) == null
        ? compatible[0].id
        : null,
    );
  }

  const selectedVariant = variants.find((v) => v.id === detailId);
  const canConfirm =
    target != null &&
    selectedVariant != null &&
    variantAccepts(selectedVariant, target, exactCategory) &&
    variantFullReason(selectedVariant, target, checkedAt) == null;

  function confirm() {
    if (!target || detailId == null || !canConfirm) return;
    startTransition(async () => {
      try {
        const result = await adminEnrollActivityParticipant(
          detailId,
          target.id,
        );
        if (!result.success) {
          toast.error(result.message);
          // A refusal over seats means the counts on screen are stale (or a
          // waiter was just invited): reload them so the picker shows why.
          router.refresh();
          return;
        }
        if (result.emailFailed) toast.warning(result.message);
        else toast.success(result.message);
        setOpen(false);
        reset();
        router.refresh();
      } catch (error) {
        toastActionError(
          error,
          "No se pudo agregar al participante. Intentá nuevamente.",
        );
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setCheckedAt(Date.now());
          setOpen(true);
          // The page may be old: reload the seat counts the picker shows.
          router.refresh();
        }}
      >
        <UserPlusIcon className="w-4 h-4 mr-1" />
        Agregar participante
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="gap-4">
          <DialogHeader className="text-left">
            <DialogTitle>Agregar participante</DialogTitle>
            <DialogDescription>
              Inscribí a un participante aunque el período de inscripción ya
              haya terminado. Le avisaremos por correo que lo inscribiste.
            </DialogDescription>
          </DialogHeader>

          {target ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
                <div className="flex min-w-0 flex-col">
                  <span className="wrap-anywhere font-medium">
                    {candidateName(target)}
                  </span>
                  <span className="wrap-anywhere text-muted-foreground">
                    {target.email}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {categoryLabel(target.category)}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  disabled={pending}
                  onClick={() => {
                    setTarget(null);
                    setDetailId(null);
                  }}
                >
                  Cambiar
                </Button>
              </div>

              <VariantPicker
                variants={variants}
                candidate={target}
                selectedId={detailId}
                exactCategory={exactCategory}
                now={checkedAt}
                disabled={pending}
                onSelect={setDetailId}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`activity-${activityId}-participant-search`}>
                Participante
              </Label>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id={`activity-${activityId}-participant-search`}
                  className="pl-9"
                  placeholder="Buscar por nombre o correo"
                  value={term}
                  autoComplete="off"
                  onChange={(event) => {
                    const value = event.target.value;
                    setTerm(value);
                    runSearch(value);
                  }}
                />
              </div>
              <CandidateList
                term={term}
                searching={searching}
                failed={searchFailed}
                candidates={candidates}
                onChoose={choose}
                onRetry={() => runSearch(term)}
              />
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setOpen(false);
                reset();
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={pending || !canConfirm}
              onClick={confirm}
            >
              {pending ? "Agregando…" : "Agregar a la actividad"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function VariantPicker({
  variants,
  candidate,
  selectedId,
  exactCategory,
  now,
  disabled,
  onSelect,
}: {
  variants: AddParticipantVariant[];
  candidate: ActivityEnrollmentCandidate;
  selectedId: number | null;
  exactCategory: boolean;
  now: number;
  disabled: boolean;
  onSelect: (id: number) => void;
}) {
  if (!variants.some((v) => variantAccepts(v, candidate, exactCategory))) {
    return (
      <p className="text-sm text-destructive">
        Ninguna variante de esta actividad acepta la categoría{" "}
        {categoryLabel(candidate.category)}.
      </p>
    );
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">Variante</legend>
      {variants.map((variant) => {
        const accepts = variantAccepts(variant, candidate, exactCategory);
        const fullReason = variantFullReason(variant, candidate, now);
        const full = fullReason != null;
        const seats = variant.participationLimit
          ? `${variant.activeCount}/${variant.participationLimit} inscritos`
          : `${variant.activeCount} inscritos`;
        const reason = !accepts
          ? variant.category
            ? `Solo ${categoryLabel(variant.category)}`
            : "Sin categoría asignada"
          : fullReason;
        return (
          <label
            key={variant.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm",
              selectedId === variant.id && "border-primary bg-primary/5",
              (!accepts || full) && "cursor-not-allowed opacity-60",
            )}
          >
            <input
              type="radio"
              name="activity-variant"
              className="mt-1 shrink-0 accent-primary"
              checked={selectedId === variant.id}
              disabled={disabled || !accepts || full}
              onChange={() => onSelect(variant.id)}
            />
            <span className="flex min-w-0 flex-col">
              <span className="break-words font-medium">{variant.label}</span>
              <span className="text-xs text-muted-foreground">
                {seats}
                {reason ? ` · ${reason}` : ""}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

function CandidateList({
  term,
  searching,
  failed,
  candidates,
  onChoose,
  onRetry,
}: {
  term: string;
  searching: boolean;
  failed: boolean;
  candidates: ActivityEnrollmentCandidate[];
  onChoose: (candidate: ActivityEnrollmentCandidate) => void;
  onRetry: () => void;
}) {
  if (term.trim().length < MIN_SEARCH_LENGTH) {
    return (
      <p className="text-xs text-muted-foreground">
        Escribí al menos {MIN_SEARCH_LENGTH} letras para buscar.
      </p>
    );
  }
  if (searching) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2Icon className="h-4 w-4 animate-spin" />
        Buscando…
      </p>
    );
  }
  if (failed) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p className="text-destructive">No pudimos buscar participantes.</p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      </div>
    );
  }
  if (candidates.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No encontramos participantes con ese nombre o correo.
      </p>
    );
  }
  return (
    <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
      {candidates.map((candidate) => {
        const blocker = candidateBlocker(candidate);
        return (
          <li key={candidate.id}>
            <button
              type="button"
              disabled={blocker != null}
              className="flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
              onClick={() => onChoose(candidate)}
            >
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarImage
                  src={
                    candidate.imageUrl ||
                    "/img/placeholders/avatar-placeholder.png"
                  }
                  alt=""
                />
              </Avatar>
              <span className="flex min-w-0 flex-col">
                <span className="wrap-anywhere font-medium">
                  {candidateName(candidate)}
                </span>
                <span className="wrap-anywhere text-xs text-muted-foreground">
                  {candidate.email} · {categoryLabel(candidate.category)}
                </span>
                {blocker && (
                  <span className="text-xs text-amber-700 dark:text-amber-300">
                    {blocker}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
