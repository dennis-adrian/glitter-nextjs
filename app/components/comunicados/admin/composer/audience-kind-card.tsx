"use client";

import { MailIcon, UsersIcon } from "lucide-react";

import {
  type ComposerEnv,
  VISITOR_FESTIVAL_MISSING_TEXT,
  VISITOR_TOO_LARGE_TEXT,
  VISITORS_EMAIL_ONLY_TEXT,
  visitorConsentText,
  visitorReachText,
  visitorScopeHelpText,
} from "@/app/components/comunicados/admin/composer/composer-copy";
import type { ComposerVisitorFestival } from "@/app/components/comunicados/admin/composer/types";
import VisitorScopePicker, {
  type VisitorScopeFields,
} from "@/app/components/comunicados/admin/composer/visitor-scope-picker";
import { Banner } from "@/app/components/ui/banner";
import { Button } from "@/app/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/card";
import { Label } from "@/app/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/app/components/ui/radio-group";
import type { ComunicadoAudiencePreview } from "@/app/lib/comunicados/audience";
import {
  type ComunicadoAudienceKind,
  visitorScopeLabel,
} from "@/app/lib/comunicados/definitions";
import { formatAudienceCount } from "@/app/lib/distribution_lists/definitions";

/**
 * "¿Para quién es?" (§L): participants with an account, or visitors and
 * guest merch buyers, never both. Switching keeps the participant lists and
 * people as they were.
 */
export function AudienceKindCard({
  kind,
  onChange,
  disabled = false,
}: {
  kind: ComunicadoAudienceKind;
  onChange: (kind: ComunicadoAudienceKind) => void;
  disabled?: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">¿Para quién es?</CardTitle>
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={kind}
          onValueChange={(value) => onChange(value as ComunicadoAudienceKind)}
          disabled={disabled}
          className="gap-3 sm:grid-cols-2"
          aria-label="Para quién es"
        >
          <Label
            htmlFor="audience-kind-users"
            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary"
          >
            <RadioGroupItem id="audience-kind-users" value="users" />
            <span className="space-y-1">
              <span className="flex items-center gap-2 font-medium">
                <UsersIcon className="h-4 w-4" aria-hidden />
                Participantes
              </span>
              <span className="block text-sm text-muted-foreground">
                Cuentas de Glitter: bandeja de la app, correo y notificación.
              </span>
            </span>
          </Label>
          <Label
            htmlFor="audience-kind-visitors"
            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary"
          >
            <RadioGroupItem id="audience-kind-visitors" value="visitors" />
            <span className="space-y-1">
              <span className="flex items-center gap-2 font-medium">
                <MailIcon className="h-4 w-4" aria-hidden />
                Visitantes y compradores
              </span>
              <span className="block text-sm text-muted-foreground">
                Sin cuenta: solo por correo, como «Novedades».
              </span>
            </span>
          </Label>
        </RadioGroup>
      </CardContent>
    </Card>
  );
}

/**
 * The audience of a comunicado to visitors (§L): every festival's visitors
 * and every guest merch buyer, or who checked in at one festival (§L8), once
 * per address, with today's count and why the rest do not get it. Email
 * only, said up front.
 */
export function VisitorAudienceCard({
  scope,
  festivals,
  onScopeChange,
  preview: latestPreview,
  previewStale,
  previewError,
  onRetryPreview,
  env,
  disabled = false,
}: {
  scope: VisitorScopeFields;
  festivals: ComposerVisitorFestival[];
  onScopeChange: (patch: Partial<VisitorScopeFields>) => void;
  /** Null without a count: also while a check-in has no festival yet. */
  preview: ComunicadoAudiencePreview | null;
  /** `preview` answers an earlier choice; the one for this scope is coming. */
  previewStale: boolean;
  previewError: string | null;
  onRetryPreview: () => void;
  env: ComposerEnv;
  disabled?: boolean;
}) {
  // Another festival's numbers under this one's name would be wrong, not just
  // old, so a stale count reads as "Contando…".
  const preview = previewStale ? null : latestPreview;
  // Before narrowing: the preview's own skip is not a reason anyone has.
  const skipped = preview ? preview.matched - preview.eligible : 0;
  const checkin = scope.visitorScope === "festival_checkin";
  const festivalMissing = checkin && scope.visitorFestivalId === null;
  const festivalName = checkin
    ? (festivals.find((festival) => festival.id === scope.visitorFestivalId)
        ?.name ?? null)
    : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Destinatarios y canal</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Banner variant="info">{VISITORS_EMAIL_ONLY_TEXT}</Banner>
        <VisitorScopePicker
          fields={scope}
          festivals={festivals}
          onChange={onScopeChange}
          disabled={disabled}
        />
        <div className="rounded-lg border px-3 py-2">
          <p className="break-words text-sm font-medium">
            {visitorScopeLabel(scope.visitorScope, festivalName)}
          </p>
          <p className="text-sm text-muted-foreground">
            {visitorScopeHelpText(scope.visitorScope)}
          </p>
          {festivalMissing ? (
            <p className="mt-1 text-sm">{VISITOR_FESTIVAL_MISSING_TEXT}</p>
          ) : preview ? (
            <p className="mt-1 text-sm">
              Pueden recibirlo hoy: {formatAudienceCount(preview.eligible)}
              {skipped > 0
                ? ` · ${formatAudienceCount(skipped)} no lo reciben`
                : ""}
            </p>
          ) : previewError ? (
            <div className="mt-1 flex items-center gap-2 text-sm text-destructive">
              {previewError}
              <Button size="sm" variant="outline" onClick={onRetryPreview}>
                Reintentar
              </Button>
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">Contando…</p>
          )}
        </div>
        {preview && preview.skipped.length > 0 && (
          <ul className="space-y-0.5 text-sm text-muted-foreground">
            {preview.skipped.map((entry) => (
              <li key={entry.reason}>
                {entry.reason}: {formatAudienceCount(entry.count)}
              </li>
            ))}
          </ul>
        )}
        {preview && (
          <p className="text-sm">
            {visitorReachText(preview, env, scope.visitorScope)}
          </p>
        )}
        {preview?.tooLarge && (
          <Banner variant="warning">{VISITOR_TOO_LARGE_TEXT}</Banner>
        )}
        <p className="text-xs text-muted-foreground">
          {visitorConsentText(scope.visitorScope, scope.visitorSurvey)}
        </p>
      </CardContent>
    </Card>
  );
}
