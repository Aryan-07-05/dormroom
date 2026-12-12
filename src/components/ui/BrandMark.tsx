import { Radio } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";

interface BrandMarkProps {
  size?: "sm" | "md";
}

export function BrandMark({ size = "md" }: BrandMarkProps) {
  const boxSize = size === "sm" ? "h-8 w-8 rounded-xl" : "h-9 w-9 rounded-xl";
  const iconSize = size === "sm" ? "h-4 w-4" : "h-4.5 w-4.5";
  const textSize = size === "sm" ? "text-base" : "text-lg";

  return (
    <div className="inline-flex items-center gap-2.5">
      <div
        className={`${boxSize} flex items-center justify-center bg-gradient-to-br from-indigo-500 via-violet-500 to-emerald-400 text-white shadow-glow-violet`}
      >
        <Radio className={iconSize} strokeWidth={2.2} />
      </div>
      <span
        className={`${textSize} bg-gradient-to-r from-white via-slate-100 to-violet-200 bg-clip-text font-bold tracking-tight text-transparent`}
      >
        {BRAND_CONFIG.name}
      </span>
    </div>
  );
}
