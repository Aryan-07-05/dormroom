import universitiesData from "@/data/universities.json";

export interface StudentDomainResult {
  isValid: boolean;
  universityName: string;
}

export interface StudentDomainDetails extends StudentDomainResult {
  domain: string;
  isGenericMatch: boolean;
  countryHint: string;
}

interface UniversityEntry {
  domain: string;
  name: string;
  country: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const KNOWN_UNIVERSITIES: UniversityEntry[] = universitiesData.universities;
const GENERIC_PATTERNS: string[] = universitiesData.genericPatterns;

/**
 * Normalizes a raw email string and extracts the lowercase domain portion.
 */
export function extractEmailDomain(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(trimmed)) {
    return null;
  }

  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex === -1) {
    return null;
  }

  return trimmed.slice(atIndex + 1);
}

/**
 * Formats a generic academic domain (e.g. "cs.example.edu") into a readable
 * fallback label while keeping it editable during onboarding.
 */
function formatFallbackUniversityName(domain: string, matchedSuffix: string): string {
  const withoutSuffix = domain.slice(0, domain.length - matchedSuffix.length);
  const parts = withoutSuffix.split(".").filter(Boolean);
  const primarySegment = parts[parts.length - 1];

  if (!primarySegment) {
    return `Verified Academic Institution (${matchedSuffix})`;
  }

  const normalized = primarySegment
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  return normalized || `Verified Academic Institution (${matchedSuffix})`;
}

/**
 * Inspects an email against the known university directory and generic academic
 * domain patterns (`.edu`, `.ac.in`, `.edu.au`, `.ac.uk`, etc.), including subdomains.
 */
export function inspectStudentDomain(email: string): StudentDomainDetails {
  const domain = extractEmailDomain(email);

  if (!domain) {
    return {
      isValid: false,
      universityName: "",
      domain: "",
      isGenericMatch: false,
      countryHint: "",
    };
  }

  // Prefer the most specific known domain match (longest domain wins for campus subdomains).
  const matchedUniversity = [...KNOWN_UNIVERSITIES]
    .sort((a, b) => b.domain.length - a.domain.length)
    .find((entry) => domain === entry.domain || domain.endsWith(`.${entry.domain}`));

  if (matchedUniversity) {
    return {
      isValid: true,
      universityName: matchedUniversity.name,
      domain,
      isGenericMatch: false,
      countryHint: matchedUniversity.country,
    };
  }

  const matchedSuffix = [...GENERIC_PATTERNS]
    .sort((a, b) => b.length - a.length)
    .find((suffix) => domain.endsWith(suffix) && domain.length > suffix.length);

  if (matchedSuffix) {
    const countryMap: Record<string, string> = {
      ".ac.in": "India",
      ".edu.in": "India",
      ".edu.au": "Australia",
      ".ac.uk": "United Kingdom",
      ".edu.sg": "Singapore",
      ".edu": "United States",
    };

    return {
      isValid: true,
      universityName: formatFallbackUniversityName(domain, matchedSuffix),
      domain,
      isGenericMatch: true,
      countryHint: countryMap[matchedSuffix] ?? "",
    };
  }

  return {
    isValid: false,
    universityName: "",
    domain,
    isGenericMatch: false,
    countryHint: "",
  };
}

/**
 * Zero-cost domain verification gate for student email addresses.
 */
export function verifyStudentDomain(email: string): StudentDomainResult {
  const { isValid, universityName } = inspectStudentDomain(email);
  return { isValid, universityName };
}
