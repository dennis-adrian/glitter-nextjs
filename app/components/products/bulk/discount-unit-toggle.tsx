"use client";

import { Button } from "@/app/components/ui/button";
import type { DiscountUnit } from "@/app/lib/products/bulk-edit";

const UNITS: { value: DiscountUnit; label: string; name: string }[] = [
  { value: "percentage", label: "%", name: "Porcentaje" },
  { value: "amount", label: "Bs", name: "Monto en bolivianos" },
];

type DiscountUnitToggleProps = {
  value: DiscountUnit;
  onChange: (unit: DiscountUnit) => void;
  disabled?: boolean;
};

/** Percentage or bolivianos, as two buttons that read as one control. */
export default function DiscountUnitToggle({
  value,
  onChange,
  disabled,
}: DiscountUnitToggleProps) {
  return (
    <div
      role="group"
      aria-label="Tipo de descuento"
      className="flex shrink-0 gap-1"
    >
      {UNITS.map((unit) => (
        <Button
          key={unit.value}
          type="button"
          size="sm"
          variant={value === unit.value ? "default" : "outline"}
          aria-pressed={value === unit.value}
          aria-label={unit.name}
          disabled={disabled}
          onClick={() => onChange(unit.value)}
          className="h-10 w-11 px-0 text-sm"
        >
          {unit.label}
        </Button>
      ))}
    </div>
  );
}
