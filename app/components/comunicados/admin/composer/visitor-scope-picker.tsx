"use client";

import { VISITOR_SURVEY_HELP_TEXT } from "@/app/components/comunicados/admin/composer/composer-copy";
import type { ComposerVisitorFestival } from "@/app/components/comunicados/admin/composer/types";
import { Label } from "@/app/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/app/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { Switch } from "@/app/components/ui/switch";
import type { ComunicadoVisitorScopeKind } from "@/app/lib/comunicados/definitions";

export type VisitorScopeFields = {
  visitorScope: ComunicadoVisitorScopeKind;
  visitorFestivalId: number | null;
  visitorSurvey: boolean;
};

/**
 * Which visitors get it (§L8): everyone, or who checked in at one festival,
 * with the festival to pick and, only then, whether it is a survey. No
 * festival is preselected: the count waits for one.
 */
export default function VisitorScopePicker({
  fields,
  festivals,
  onChange,
  disabled = false,
}: {
  fields: VisitorScopeFields;
  /** Finished ones included, most recent first. */
  festivals: ComposerVisitorFestival[];
  onChange: (patch: Partial<VisitorScopeFields>) => void;
  disabled?: boolean;
}) {
  const checkin = fields.visitorScope === "festival_checkin";
  return (
    <div className="space-y-3">
      <RadioGroup
        value={fields.visitorScope}
        onValueChange={(value) =>
          onChange({ visitorScope: value as ComunicadoVisitorScopeKind })
        }
        disabled={disabled}
        className="gap-2"
        aria-label="A qué visitantes"
      >
        <Label
          htmlFor="visitor-scope-all"
          className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary"
        >
          <RadioGroupItem id="visitor-scope-all" value="all" />
          <span className="min-w-0 break-words">
            Todos los visitantes y compradores
          </span>
        </Label>
        <Label
          htmlFor="visitor-scope-checkin"
          className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary"
        >
          <RadioGroupItem id="visitor-scope-checkin" value="festival_checkin" />
          <span className="min-w-0 break-words">
            Quienes hicieron check-in en un festival
          </span>
        </Label>
      </RadioGroup>

      {checkin && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="space-y-1.5">
            <Label htmlFor="visitor-scope-festival">Festival</Label>
            <Select
              value={
                fields.visitorFestivalId === null
                  ? ""
                  : String(fields.visitorFestivalId)
              }
              onValueChange={(value) =>
                onChange({ visitorFestivalId: Number(value) })
              }
              disabled={disabled}
            >
              <SelectTrigger
                id="visitor-scope-festival"
                className="h-auto min-h-10 gap-2 text-left [&>span]:line-clamp-none [&>span]:min-w-0 [&>span]:whitespace-normal [&>span]:break-words"
              >
                <SelectValue placeholder="Elegí un festival" />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-2rem)]">
                {festivals.map((festival) => (
                  <SelectItem
                    key={festival.id}
                    value={String(festival.id)}
                    className="whitespace-normal break-words"
                  >
                    {festival.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {festivals.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Todavía no hay festivales para elegir.
              </p>
            )}
          </div>
          <div className="flex items-start gap-3">
            <Switch
              id="visitor-scope-survey"
              checked={fields.visitorSurvey}
              onCheckedChange={(visitorSurvey) => onChange({ visitorSurvey })}
              disabled={disabled}
            />
            <div className="min-w-0 space-y-1">
              <Label htmlFor="visitor-scope-survey" className="break-words">
                Es una encuesta sobre este festival
              </Label>
              <p className="text-sm text-muted-foreground">
                {VISITOR_SURVEY_HELP_TEXT}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
