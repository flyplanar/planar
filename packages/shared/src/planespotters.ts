/** Photo of an aircraft from the public Planespotters.net API (https://www.planespotters.net/photo/api). */
export interface AircraftPhoto {
  /** Address of the image, to be loaded as is by the phone that shows it. */
  imageUrl: string;
  width: number;
  height: number;
  /** Page of the photo, which the image has to open. */
  pageUrl: string;
  photographer: string;
}

export const aircraftPhotoUrl = (registration: string) =>
  `https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(registration.trim().toUpperCase())}`;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/** The page opens in the browser: only follow a link that really leads to Planespotters. */
function isPlanespottersPage(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && (hostname === 'planespotters.net' || hostname.endsWith('.planespotters.net'));
  } catch {
    return false;
  }
}

/** First usable photo of a response; null when there is none, or none that can be credited. */
export function parseAircraftPhoto(body: unknown): AircraftPhoto | null {
  const photos = (body as { photos?: unknown } | null)?.photos;
  if (!Array.isArray(photos)) return null;
  for (const photo of photos as Record<string, any>[]) {
    const image = photo?.thumbnail_large ?? photo?.thumbnail;
    const imageUrl = text(image?.src);
    const pageUrl = text(photo?.link);
    const photographer = text(photo?.photographer);
    const width = Number(image?.size?.width);
    const height = Number(image?.size?.height);
    if (!imageUrl?.startsWith('https://') || !pageUrl || !isPlanespottersPage(pageUrl) || !photographer) continue;
    if (!(width > 0 && height > 0)) continue;
    return { imageUrl, width, height, pageUrl, photographer };
  }
  return null;
}
