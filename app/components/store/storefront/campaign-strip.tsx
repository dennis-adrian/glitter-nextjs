"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type CampaignStripProps = {
  text: string;
  /** The campaign's offers. */
  href: string;
};

/**
 * The running campaign's announcement, one line above the store header on
 * Tiendita's pages. It scrolls away with the page; the header under it sticks.
 */
export default function CampaignStrip({ text, href }: CampaignStripProps) {
  const pathname = usePathname();
  if (!pathname.startsWith("/merch")) return null;

  return (
    <aside aria-label="Campaña en curso" className="bg-brand-deep text-white">
      <p className="container flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 py-2 text-center text-sm">
        <span className="min-w-0 break-words">{text}</span>
        {pathname === href ? null : (
          <Link
            href={href}
            className="font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Ver ofertas
          </Link>
        )}
      </p>
    </aside>
  );
}
