"use client";

import { useRef, useState, type ReactNode } from "react";
import { UploadIcon } from "lucide-react";

import { Button } from "@/app/components/ui/button";
import { cn } from "@/lib/utils";

type FileDropAreaProps = {
  accept: string;
  multiple?: boolean;
  title: string;
  hint: ReactNode;
  buttonLabel: string;
  onFiles: (files: File[]) => void;
};

/** A drop target with a button, for people who would rather pick files. */
export default function FileDropArea({
  accept,
  multiple = false,
  title,
  hint,
  buttonLabel,
  onFiles,
}: FileDropAreaProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length > 0)
          onFiles(multiple ? dropped : dropped.slice(0, 1));
      }}
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed p-6 text-center transition-colors",
        isDragging ? "border-primary bg-accent" : "border-input",
      )}
    >
      <UploadIcon className="size-6 text-muted-foreground" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{title}</p>
        <div className="text-sm break-words text-muted-foreground">{hint}</div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          // Reset, so picking the same file again still fires a change.
          event.target.value = "";
          if (picked.length > 0) onFiles(picked);
        }}
      />
      <Button
        type="button"
        variant="outline"
        onClick={() => inputRef.current?.click()}
      >
        {buttonLabel}
      </Button>
    </div>
  );
}
