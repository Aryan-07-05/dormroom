"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  FileBadge,
  ImagePlus,
  Loader2,
  MapPin,
  School,
  Trash2,
  X,
} from "lucide-react";
import type { PendingFallbackSubmission } from "@/types/database";

interface FallbackVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const PENDING_SUBMISSION_STORAGE_KEY = "cr_pending_fallback_verification";

export function FallbackVerificationModal({
  isOpen,
  onClose,
}: FallbackVerificationModalProps) {
  const router = useRouter();
  const [universityName, setUniversityName] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [fileName, setFileName] = useState("");
  const [previewDataUrl, setPreviewDataUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please upload an image file (JPG, PNG, or WEBP) of your Student ID.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError("Student ID photo must be under 5 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setFileName(file.name);
        setPreviewDataUrl(reader.result);
      }
    };
    reader.onerror = () => {
      setError("Could not read the selected image. Please try another file.");
    };
    reader.readAsDataURL(file);
  };

  const clearSelectedPhoto = () => {
    setFileName("");
    setPreviewDataUrl("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!universityName.trim() || !city.trim()) {
      setError("Please enter both your university name and city.");
      return;
    }

    if (!previewDataUrl) {
      setError("Please attach a photo of your Student ID card for manual verification.");
      return;
    }

    setIsSubmitting(true);

    const payload: PendingFallbackSubmission = {
      universityName: universityName.trim(),
      city: city.trim(),
      country: country.trim() || "Unspecified",
      contactEmail: contactEmail.trim(),
      fileName,
      previewDataUrl,
      submittedAt: new Date().toISOString(),
      is_verified: false,
    };

    try {
      sessionStorage.setItem(PENDING_SUBMISSION_STORAGE_KEY, JSON.stringify(payload));
      document.cookie = "cr_pending_verification=1; path=/; max-age=86400; SameSite=Lax";
    } catch {
      // If sessionStorage quota is exceeded by a large base64 preview, store metadata without blocking navigation.
      const compactPayload: PendingFallbackSubmission = {
        ...payload,
        previewDataUrl: "",
      };
      sessionStorage.setItem(
        PENDING_SUBMISSION_STORAGE_KEY,
        JSON.stringify(compactPayload)
      );
      document.cookie = "cr_pending_verification=1; path=/; max-age=86400; SameSite=Lax";
    }

    onClose();
    router.push("/pending-verification");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fallback-modal-title"
    >
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-slate-800 bg-surface p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-300">
              <FileBadge className="h-3.5 w-3.5" />
              Manual Student ID Review
            </span>
            <h2
              id="fallback-modal-title"
              className="mt-2 text-lg font-semibold text-white"
            >
              Verify with your Student ID
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              If your college doesn&apos;t issue student emails, submit your campus
              details and an ID photo. Your account stays{" "}
              <code className="rounded bg-slate-800 px-1 py-0.5 text-slate-200">
                Pending Verification
              </code>{" "}
              until reviewed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="fallback-university"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              University / College Name *
            </label>
            <div className="relative">
              <School className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                id="fallback-university"
                type="text"
                required
                value={universityName}
                onChange={(e) => setUniversityName(e.target.value)}
                placeholder="e.g. St. Xavier's College, Mumbai"
                className="w-full rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fallback-city"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Campus City *
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="fallback-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Bengaluru"
                  className="w-full rounded-xl border border-slate-800 bg-canvas py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="fallback-country"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Country
              </label>
              <input
                id="fallback-country"
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="e.g. India"
                className="w-full rounded-xl border border-slate-800 bg-canvas px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="fallback-email"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Personal Email (for verification update)
            </label>
            <input
              id="fallback-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="alex@gmail.com"
              className="w-full rounded-xl border border-slate-800 bg-canvas px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">
              Student ID Card Photo *
            </span>

            {!previewDataUrl ? (
              <label
                htmlFor="student-id-upload"
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-canvas/70 px-4 py-6 text-center transition hover:border-indigo-500/70 hover:bg-slate-900/70"
              >
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-400">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-medium text-slate-200">
                  Tap to upload Student ID photo
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  PNG, JPG, or WEBP up to 5 MB (client-side preview)
                </p>
                <input
                  id="student-id-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-canvas">
                <div className="relative aspect-[16/9] w-full bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewDataUrl}
                    alt="Student ID preview"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between border-t border-slate-800 px-3 py-2">
                  <span className="truncate text-xs text-slate-300">
                    {fileName}
                  </span>
                  <button
                    type="button"
                    onClick={clearSelectedPhoto}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-400 transition hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-800 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit for Verification
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
