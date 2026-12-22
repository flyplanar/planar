import { fetchAviationWeather, type AviationWeatherFetch, type AviationWeatherSnapshot, type WeatherLanguage } from '@planar/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAirportByCode } from '@/db/airports';
import { requestWithTimeout } from '@/network/request';

const WEATHER_TIMEOUT_MS = 15_000;

const get: AviationWeatherFetch = (url, init) =>
  requestWithTimeout(url, init, WEATHER_TIMEOUT_MS, async (response) => {
    const body: unknown = await response.json().catch(() => null);
    return { status: response.status, json: async () => body };
  });

export type AirportWeatherState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'ready'; report: AviationWeatherSnapshot }
  | { status: 'error'; message: string };

interface KeyedState {
  key: string;
  state: AirportWeatherState;
}

interface AirportWeatherController {
  state: AirportWeatherState;
  retry: () => void;
}

/** Resolve the airport's real ICAO code before loading reports, without exposing stale results. */
export function useAirportWeather(airportIdent: string, language: WeatherLanguage): AirportWeatherController {
  const { t } = useTranslation();
  const ident = airportIdent.trim().toUpperCase();
  const [attempt, setAttempt] = useState(0);
  const key = `${ident}:${language}:${attempt}`;
  const [result, setResult] = useState<KeyedState | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const airport = await getAirportByCode(ident);
        const station = airport?.icao?.trim().toUpperCase();
        if (!station || !/^[A-Z]{4}$/.test(station)) {
          if (active) setResult({ key, state: { status: 'unavailable' } });
          return;
        }

        const report = await fetchAviationWeather(station, { language, get });
        if (active) setResult({ key, state: { status: 'ready', report } });
      } catch {
        if (active) {
          setResult({
            key,
            state: { status: 'error', message: t('weather.error') },
          });
        }
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [ident, key, language, t]);

  return {
    state: result?.key === key ? result.state : { status: 'loading' },
    retry: () => setAttempt((current) => current + 1),
  };
}
