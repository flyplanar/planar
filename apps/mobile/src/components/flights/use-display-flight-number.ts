import { useEffect, useState } from 'react';
import { displayFlightNumber } from '@/db/airlines';
import type { FlightRow } from '@/db/flights';

type FlightNumberParts = Pick<FlightRow, 'carrier' | 'number'>;
type ResolvedNumber = { key: string; value: string | null };

/** Resolves the stored carrier code to its display IATA code without blocking the first render. */
export function useDisplayFlightNumber(flight: FlightNumberParts | null): string | null {
  const carrier = flight?.carrier ?? null;
  const number = flight?.number ?? null;
  const key = `${carrier ?? ''}\u0000${number ?? ''}`;
  const [resolved, setResolved] = useState<ResolvedNumber | null>(null);
  const fallback = carrier && number ? `${carrier} ${number}` : number;

  useEffect(() => {
    let active = true;
    void displayFlightNumber({ carrier, number }).then((value) => {
      if (active) setResolved({ key, value });
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [carrier, key, number]);

  return resolved?.key === key ? resolved.value : fallback;
}
