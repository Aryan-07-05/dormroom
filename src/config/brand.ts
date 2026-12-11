/**
 * Single source of truth for platform branding.
 * Update `name` and related strings here to rebrand the entire application.
 */
export const BRAND_CONFIG = {
  name: "DormRoom",
  shortMark: "DR",
  tagline: "Spontaneous 1-on-1 audio & video hangouts for verified college students.",
  description:
    "Meet verified peers on your campus or across universities worldwide for study sessions, late-night talks, and real college friendships.",
  supportEmail: "verify@dormroom.campus",
  maxInterestTags: 5,
} as const;

export const VIBE_INTENTS = [
  {
    value: "Friends & Hangouts",
    label: "Friends & Hangouts",
    description: "Meet new peers, chill between lectures, or grab virtual coffee.",
  },
  {
    value: "Study & Projects",
    label: "Study & Projects",
    description: "Find accountability partners, hackathon teammates, or study buddies.",
  },
  {
    value: "Open to Dating",
    label: "Open to Dating",
    description: "Subtle tag — still campus-first, casual, and conversation-led.",
  },
] as const;

export const INTEREST_SUGGESTIONS = [
  "Coding",
  "Music",
  "Gaming",
  "Startups",
  "Anime",
  "Fitness",
  "Design",
  "AI & ML",
  "Photography",
  "Films",
  "Books",
  "Cricket",
  "Football",
  "Cooking",
  "Finance",
  "Research",
  "Travel",
  "Chess",
  "Podcasts",
  "Robotics",
] as const;
