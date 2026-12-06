"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/app/components/ui/button";
import { Textarea } from "@/app/components/ui/textarea";
import { SectionCard } from "@/app/components/volunteers/admin/tasks/application-sections";
import { NotesList } from "@/app/components/volunteers/admin/tasks/notes-section";
import { toastActionError } from "@/app/lib/errors/action-error";
import { addMentorshipApplicationNote } from "@/app/lib/mentorship/admin-actions";
import {
  MENTORSHIP_NOTE_MAX_LENGTH,
  MENTORSHIP_REVIEW_COPY,
  type MentorshipNote,
} from "@/app/lib/mentorship/review";

/**
 * "Notas internas": what the team wrote about the application, oldest first,
 * each signed, and a box to add one more. Never shown or sent to the
 * applicant.
 */
export default function MentorshipNotesCard({
  callId,
  applicationId,
  notes,
}: {
  callId: number;
  applicationId: number;
  notes: MentorshipNote[];
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [isSaving, startSaving] = useTransition();

  const save = () =>
    startSaving(async () => {
      try {
        const result = await addMentorshipApplicationNote({
          callId,
          applicationId,
          body,
        });
        if (!result.success) {
          toast.error(result.message);
          return;
        }
        setBody("");
        toast.success(result.message);
        router.refresh();
      } catch (error) {
        toastActionError(error, MENTORSHIP_REVIEW_COPY.genericError);
      }
    });

  return (
    <SectionCard id="mentorship-notes" title="Notas internas">
      <p className="text-sm break-words text-muted-foreground">
        Solo las ve el equipo. La persona que postuló nunca las recibe.
      </p>
      <NotesList notes={notes} legacyNote={null} />
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor="mentorship-note" className="sr-only">
          Agregar una nota
        </label>
        <Textarea
          id="mentorship-note"
          rows={3}
          placeholder="Agregar una nota"
          maxLength={MENTORSHIP_NOTE_MAX_LENGTH}
          value={body}
          // Read-only while saving, so nothing typed meanwhile is cleared.
          readOnly={isSaving}
          aria-busy={isSaving}
          onChange={(event) => setBody(event.target.value)}
          className="max-w-160"
        />
        {body.trim() && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start md:min-h-10"
            disabled={isSaving}
            onClick={save}
          >
            Guardar nota
          </Button>
        )}
      </div>
    </SectionCard>
  );
}
