/** Human-readable labels for listing enums shared across cards, filters and chips. */

export const PROPERTY_TYPE_LABELS: Record<string, string> = {
  APARTMENT: "Apartment",
  STUDIO: "Studio",
  VILLA: "Villa",
  HOUSE: "House",
  ROOM: "Room",
  LOFT: "Loft",
};

export function propertyTypeLabel(type: string): string {
  return PROPERTY_TYPE_LABELS[type.toUpperCase()] ?? "Stay";
}
