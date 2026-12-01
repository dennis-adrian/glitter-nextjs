"use client";

import { useLayoutEffect, useRef, useState } from "react";

type ScaledPreviewProps = {
  /** The width the content is laid out at, in px, before it is scaled. */
  width: number;
  children: React.ReactNode;
};

/**
 * Shows wide content shrunk to the width available, the way a thumbnail of
 * a screen would: laid out at `width`, then scaled down as a whole, so its
 * proportions are the real ones. It is a picture, not a control: nothing in
 * it takes focus or clicks.
 */
export default function ScaledPreview({ width, children }: ScaledPreviewProps) {
  const frame = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ scale: number; height: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    const frameNode = frame.current;
    const contentNode = content.current;
    if (!frameNode || !contentNode) return;
    const measure = () => {
      const scale = Math.min(1, frameNode.clientWidth / width);
      setSize({ scale, height: contentNode.offsetHeight * scale });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frameNode);
    observer.observe(contentNode);
    return () => observer.disconnect();
  }, [width]);

  return (
    <div
      ref={frame}
      inert
      className="overflow-hidden"
      // Until it is measured it takes no room, so nothing jumps.
      style={{ height: size?.height ?? 0 }}
    >
      <div
        ref={content}
        className="origin-top-left"
        style={{ width, transform: `scale(${size?.scale ?? 1})` }}
      >
        {children}
      </div>
    </div>
  );
}
