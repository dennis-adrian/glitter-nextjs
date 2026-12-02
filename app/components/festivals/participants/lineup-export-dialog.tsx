"use client";

import { DownloadIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button, buttonVariants } from "@/app/components/ui/button";
import { Checkbox } from "@/app/components/ui/checkbox";
import {
  DrawerDialog,
  DrawerDialogClose,
  DrawerDialogContent,
  DrawerDialogDescription,
  DrawerDialogHeader,
  DrawerDialogTitle,
  DrawerDialogTrigger,
} from "@/app/components/ui/drawer-dialog";
import { useMediaQuery } from "@/app/hooks/use-media-query";
import {
  availableLineupColumns,
  DEFAULT_LINEUP_EXPORT_OPTIONS,
  LINEUP_EXPORT_FORMATS,
  LINEUP_EXPORT_STATUSES,
  LINEUP_EXPORT_STATUS_LABELS,
  lineupExportPath,
  type LineupExportColumnKey,
  type LineupExportFormat,
  type LineupExportOptions,
  type LineupExportStatus,
} from "@/app/lib/festivals/lineup-export/definitions";
import { cn } from "@/app/lib/utils";

const FORMAT_LABELS: Record<LineupExportFormat, string> = {
  xlsx: "Excel (.xlsx)",
  csv: "CSV (.csv)",
};

function toggled<T>(list: readonly T[], value: T, on: boolean): T[] {
  return on ? [...list, value] : list.filter((item) => item !== value);
}

function Option({
  checked,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 items-start gap-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(state) => onCheckedChange(state === true)}
      />
      <label htmlFor={id} className="min-w-0 text-sm leading-5 break-words">
        {children}
      </label>
    </div>
  );
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      {children}
    </fieldset>
  );
}

/**
 * "Exportar" on the festival's Participantes page: pick the columns, the
 * reservation statuses and the file format, then download the line-up. The
 * download is a plain link to the export route, so the browser saves the file
 * and nothing is fetched until it is asked for.
 */
export default function LineupExportDialog({
  festivalId,
  isAdmin,
}: {
  festivalId: number;
  /** Full admins also get the contact columns. */
  isAdmin: boolean;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<LineupExportOptions>(
    DEFAULT_LINEUP_EXPORT_OPTIONS,
  );
  const columns = availableLineupColumns(isAdmin);
  const lineupColumns = columns.filter((column) => column.isDefault);
  const extraColumns = columns.filter((column) => !column.isDefault);
  const canExport = options.columns.length > 0 && options.statuses.length > 0;

  function columnOption(column: (typeof columns)[number]) {
    return (
      <Option
        key={column.key}
        checked={options.columns.includes(column.key)}
        onCheckedChange={(on) =>
          setOptions((current) => ({
            ...current,
            columns: toggled<LineupExportColumnKey>(
              current.columns,
              column.key,
              on,
            ),
          }))
        }
      >
        {column.header}
      </Option>
    );
  }

  const downloadLabel = (
    <>
      <DownloadIcon className="mr-2 h-4 w-4 shrink-0" aria-hidden />
      Descargar {FORMAT_LABELS[options.format]}
    </>
  );

  const formatGroup = (
    <Group legend="Formato">
      <div className="flex flex-wrap gap-2">
        {LINEUP_EXPORT_FORMATS.map((format) => (
          <Button
            key={format}
            type="button"
            size="sm"
            variant={options.format === format ? "default" : "outline"}
            aria-pressed={options.format === format}
            onClick={() => setOptions((current) => ({ ...current, format }))}
          >
            {FORMAT_LABELS[format]}
          </Button>
        ))}
      </div>
    </Group>
  );

  return (
    <DrawerDialog isDesktop={isDesktop} open={open} onOpenChange={setOpen}>
      <DrawerDialogTrigger isDesktop={isDesktop}>
        <Button type="button" variant="outline">
          <DownloadIcon className="mr-2 h-4 w-4 shrink-0" aria-hidden />
          Exportar
        </Button>
      </DrawerDialogTrigger>

      <DrawerDialogContent
        isDesktop={isDesktop}
        className="sm:max-w-xl"
        // Only checkboxes to lose: tapping outside closes it.
        onPointerDownOutside={() => {}}
        onInteractOutside={() => {}}
      >
        <DrawerDialogHeader isDesktop={isDesktop}>
          <DrawerDialogTitle isDesktop={isDesktop} className="text-left">
            Exportar line-up
          </DrawerDialogTitle>
          <DrawerDialogDescription isDesktop={isDesktop} className="text-left">
            Una fila por participante, ordenadas por sector y número de espacio.
          </DrawerDialogDescription>
        </DrawerDialogHeader>

        {/* On a phone everything but the download scrolls as one piece: the
            drawer is at most 80vh, and pinning more than one button left a
            short phone a few lines of list. */}
        <div
          className={cn(
            "flex flex-col gap-5 overflow-y-auto",
            isDesktop ? "max-h-[60vh]" : "min-h-0 flex-1 px-4 pb-2",
          )}
        >
          <Group legend="Columnas del line-up">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {lineupColumns.map(columnOption)}
            </div>
          </Group>
          <Group legend="Más columnas">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {extraColumns.map(columnOption)}
            </div>
          </Group>
          <Group legend="Reservas">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {LINEUP_EXPORT_STATUSES.map((status) => (
                <Option
                  key={status}
                  checked={options.statuses.includes(status)}
                  onCheckedChange={(on) =>
                    setOptions((current) => ({
                      ...current,
                      statuses: toggled<LineupExportStatus>(
                        current.statuses,
                        status,
                        on,
                      ),
                    }))
                  }
                >
                  {LINEUP_EXPORT_STATUS_LABELS[status]}
                </Option>
              ))}
              <Option
                checked={options.includeExternals}
                onCheckedChange={(on) =>
                  setOptions((current) => ({
                    ...current,
                    includeExternals: on,
                  }))
                }
              >
                Incluir participantes externos
              </Option>
            </div>
          </Group>
          {!isDesktop && formatGroup}
          {!isDesktop && (
            <DrawerDialogClose isDesktop={false}>
              <Button variant="outline">Cerrar</Button>
            </DrawerDialogClose>
          )}
        </div>

        {/* Outside the scrolling list, so the download stays in view
            however many columns there are. */}
        <div
          className={cn(
            "flex shrink-0 flex-col gap-3",
            !isDesktop && "px-4 pt-2 pb-4",
          )}
        >
          {isDesktop && formatGroup}
          {canExport ? (
            // A plain link: the browser downloads the file.
            <a
              href={lineupExportPath(festivalId, options)}
              download
              className={cn(buttonVariants({ wrap: true }))}
            >
              {downloadLabel}
            </a>
          ) : (
            <>
              <Button type="button" wrap disabled>
                {downloadLabel}
              </Button>
              <p className="text-sm text-muted-foreground" role="status">
                Elegí al menos una columna y un estado de reserva.
              </p>
            </>
          )}
        </div>
      </DrawerDialogContent>
    </DrawerDialog>
  );
}
