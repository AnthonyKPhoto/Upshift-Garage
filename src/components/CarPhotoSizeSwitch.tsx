"use client";

import { Car } from "lucide-react";
import { usePrefs } from "@/hooks/use-prefs";
import { setPrefs } from "@/lib/prefs";
import { CAR_PHOTO_SIZES } from "@/lib/car-photo-size";

/** Compact S / M / L switch for car photo size (saved to the account; same setting as Settings → General). */
export function CarPhotoSizeSwitch({ className = "" }: { className?: string }) {
  const { carPhotoSize } = usePrefs();
  return (
    <div role="radiogroup" aria-label="Car photo size" title="Car photo size" data-segmented
      className={`inline-flex items-center h-9 rounded-lg border border-border bg-secondary shadow-sm p-1 gap-0.5 ${className}`}>
      <Car className="w-3.5 h-3.5 text-muted-foreground mx-1.5" aria-hidden />
      {CAR_PHOTO_SIZES.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={carPhotoSize === s.id} title={`${s.label} car photos`}
          onClick={() => setPrefs({ carPhotoSize: s.id })}
          className={`w-7 h-7 rounded-md text-xs font-semibold transition-colors ${carPhotoSize === s.id ? "bg-theme text-white shadow-sm" : "text-muted-foreground hover:text-foreground hover:bg-accent"}`}>
          {s.label[0]}
        </button>
      ))}
    </div>
  );
}
