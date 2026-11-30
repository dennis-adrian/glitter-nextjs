import type {
  Announcements,
  ScreenReaderInstructions,
  UniqueIdentifier,
} from "@dnd-kit/core";

/** How a screen reader is told to reorder the grid with the keyboard. */
export const showcaseScreenReaderInstructions: ScreenReaderInstructions = {
  draggable:
    "Para mover un producto, presioná Espacio o Enter. Usá las flechas para cambiar su posición y volvé a presionar Espacio o Enter para soltarlo. Presioná Escape para cancelar.",
};

export function positionMessage(name: string, position: number, total: number) {
  return `${name} pasó a la posición ${position} de ${total}.`;
}

/**
 * dnd-kit's drag announcements, in Spanish. The grid only reorders on drop,
 * so while dragging the target's own index is the position being offered.
 */
export function buildShowcaseAnnouncements(
  items: { id: number; name: string }[],
): Announcements {
  const total = items.length;
  const nameOf = (id: UniqueIdentifier) =>
    items.find((item) => item.id === id)?.name ?? "El producto";
  const positionOf = (id: UniqueIdentifier) =>
    items.findIndex((item) => item.id === id) + 1;

  return {
    onDragStart: ({ active }) =>
      `Levantaste ${nameOf(active.id)}. Está en la posición ${positionOf(active.id)} de ${total}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${nameOf(active.id)} está sobre la posición ${positionOf(over.id)} de ${total}.`
        : `${nameOf(active.id)} ya no está sobre ninguna posición.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `Soltaste ${nameOf(active.id)} en la posición ${positionOf(over.id)} de ${total}.`
        : `Soltaste ${nameOf(active.id)}. Volvió a la posición ${positionOf(active.id)} de ${total}.`,
    onDragCancel: ({ active }) =>
      `Movimiento cancelado. ${nameOf(active.id)} volvió a la posición ${positionOf(active.id)} de ${total}.`,
  };
}
