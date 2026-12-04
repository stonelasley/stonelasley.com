"use client";

import { trackRecipePrint } from "@/lib/analytics";

export function PrintButton({ slug, title }: { slug: string; title: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        trackRecipePrint({ slug, title });
        window.print();
      }}
      className="bg-muted hover:bg-accent no-print text-small h-11 rounded-md px-4 font-medium transition-colors active:scale-95"
    >
      Print recipe
    </button>
  );
}
