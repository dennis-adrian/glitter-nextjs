"use client";

import { useId } from "react";

import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import {
  showcaseContextKey,
  type ShowcaseContext,
  type ShowcaseContextGroup,
} from "@/app/lib/products/ordering-definitions";

type ShowcaseContextPickerProps = {
  groups: ShowcaseContextGroup[];
  active: ShowcaseContext;
  disabled?: boolean;
  onSelect: (context: ShowcaseContext) => void;
};

export default function ShowcaseContextPicker({
  groups,
  active,
  disabled,
  onSelect,
}: ShowcaseContextPickerProps) {
  const id = useId();
  const options = groups.flatMap((group) => group.options);

  return (
    <div className="w-full min-w-0 space-y-1.5 sm:max-w-sm">
      <Label htmlFor={id}>Qué ordenar</Label>
      <Select
        value={showcaseContextKey(active)}
        disabled={disabled}
        onValueChange={(key) => {
          const option = options.find(
            (item) => showcaseContextKey(item.context) === key,
          );
          if (option) onSelect(option.context);
        }}
      >
        <SelectTrigger id={id} className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-w-[calc(100vw-1.5rem)]">
          {groups.map((group) => (
            <SelectGroup key={group.label}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.options.map((option) => (
                <SelectItem
                  key={showcaseContextKey(option.context)}
                  value={showcaseContextKey(option.context)}
                  className="break-words"
                >
                  {option.label} ({option.productCount})
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
