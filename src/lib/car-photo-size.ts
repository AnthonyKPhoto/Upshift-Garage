// Small / Medium / Large car photos (Settings → General, the Garage page, a vehicle's page). Stored in prefs as
// `carPhotoSize`, synced per account. Medium is the original look everywhere. Classes are written out in full so
// Tailwind keeps them.
export type CarPhotoSize = "sm" | "md" | "lg";
export const CAR_PHOTO_SIZES: { id: CarPhotoSize; label: string }[] = [
  { id: "sm", label: "Small" }, { id: "md", label: "Medium" }, { id: "lg", label: "Large" },
];

export const CAR_PHOTO_CLASS = {
  /** the photo next to the name at the top of a vehicle's page */
  header:    { sm: "w-24 h-16 sm:w-32 sm:h-24", md: "w-28 h-20 sm:w-40 sm:h-[7.5rem]", lg: "w-40 h-28 sm:w-80 sm:h-56" },
  /** the photo strip on a Garage page card */
  garage:    { sm: "h-32", md: "h-48", lg: "h-72" },
  /** the photo strip on a dashboard car card */
  dashboard: { sm: "h-28", md: "h-44", lg: "h-64" },
} as const;
