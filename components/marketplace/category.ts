import type { ListingCategory } from "@/lib/arc/listing-metadata";

export const CATEGORY_LABEL: Record<ListingCategory, string> = {
  research: "Research",
  design: "Design",
  data: "Data",
  media: "Media",
  document: "Document",
  code: "Code",
  other: "Other",
};

export const ALL_CATEGORIES: readonly ListingCategory[] = [
  "research",
  "design",
  "data",
  "media",
  "document",
  "code",
  "other",
];
