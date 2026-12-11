"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Clock, FileCheck2, MapPin, School, ShieldAlert } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";
import { PENDING_SUBMISSION_STORAGE_KEY } from "@/components/auth/FallbackVerificationModal";
import { BrandMark } from "@/components/ui/BrandMark";
import type { PendingFallbackSubmission } from "@/types/database";

interface PendingStatusCardProps {
  serverProfile?: {
    universityName: string;
    city: string;
    country: string;
    email: string | null;
  } | null;
}

export function PendingStatusCard({ serverProfile }: PendingStatusCardProps) {
  const [fallbackSubmission, setFallbackSubmission] =
    useState<PendingFallbackSubmission | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_SUBMISSION_STORAGE_KEY);
      if (raw) {
        setFallbackSubmission(JSON.parse(raw) as PendingFallbackSubmission);
      }
    } catch {
      setFallbackSubmission(null);
    } finally {
      setLoaded(true);
    }
  }, []);

  const universityName =
    serverProfile?.universityName ?? fallbackSubmission?.universityName ?? "Your Campus";
  const city = serverProfile?.city ?? fallbackSubmission?.city ?? "";
  const country = serverProfile?.country ?? fallbackSubmission?.country ?? "";

  return (
    <div className="bg-campus-grid min-h-screen px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-xl">
        <header className="mb-8 flex items-center justify-between">
          <BrandMark size="sm" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            Pending Verification
          </span>
        </header>

        <div className="rounded-3xl border border-slate-800 bg-surface/95 p-6 shadow-2xl backdrop-blur sm:p-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-300">
            <ShieldAlert className="h-6 w-6" />
          </div>

          <h1 className="text-2xl font-bold text-white">
            Student ID Verification Pending
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Thanks for submitting your campus details to {BRAND_CONFIG.name}.
            Your account status is currently marked as{" "}
            <code className="rounded bg-slate-800 px-1.5 py-0.5 text-xs text-amber-300">
              is_verified = false
            </code>{" "}
            until an ID check clears.
          </p>

          <div className="mt-6 space-y-3 rounded-2xl border border-slate-800 bg-canvas/80 p-4">
            <div className="flex items-center gap-2.5 text-sm text-slate-200">
              <School className="h-4 w-4 text-indigo-400" />
              <span className="font-medium">{universityName}</span>
            </div>

            {(city || country) && (
              <div className="flex items-center gap-2.5 text-xs text-slate-400">
                <MapPin className="h-4 w-4 text-slate-500" />
                <span>
                  {[city, country].filter((v) => v && v !== "Unspecified").join(", ")}
                </span>
              </div>
            )}

            {fallbackSubmission?.fileName && (
              <div className="flex items-center gap-2.5 text-xs text-emerald-300">
                <FileCheck2 className="h-4 w-4" />
                <span>ID Photo Attached: {fallbackSubmission.fileName}</span>
              </div>
            )}
          </div>

          {loaded && fallbackSubmission?.previewDataUrl && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-800 bg-canvas">
              <div className="border-b border-slate-800 px-3.5 py-2 text-xs font-medium text-slate-400">
                Submitted ID Preview (local preview only)
              </div>
              <div className="aspect-[16/9] w-full bg-slate-950">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={fallbackSubmission.previewDataUrl}
                  alt="Submitted Student ID preview"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-800 bg-surface-elevated px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Verification Gate
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
