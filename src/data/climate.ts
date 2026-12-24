import type { Dataset, GeoPoint } from "./types";
import { channel } from "./sources";

// "Hear climate change": one step per year, 1950 → 2049, from Open-Meteo's
// free Climate API (CMIP6 HighResMIP model runs, ~10 km downscaled).
// 1950–2014 is the model's historical run, 2015–2049 its projection, so the
// whole series is simulated by one model and stays consistent end to end.

export const CLIMATE_START = 1950;
export const CLIMATE_END = 2049; // the model series has no values for 2050
export const CLIMATE_MODEL = "EC_Earth3P_HR";
export const CLIMATE_MODEL_LABEL = "EC-Earth3P-HR (CMIP6)";

const HOT_DAY_C = 30; // "heißer Tag": daily max ≥ 30 °C
const TROPICAL_NIGHT_C = 20; // "Tropennacht": daily min ≥ 20 °C
const TREND_WINDOW = 11; // years, centred rolling mean

interface DailyClimate {
  time: string[];
  tmax: number[];
  tmin: number[];
  precip: number[];
}

// With a single model the API returns plain keys; with several it suffixes
// them with the model name. Accept either.
function pick(daily: Record<string, unknown>, key: string): number[] {
  const hit = Object.keys(daily).find((k) => k === key || k.startsWith(`${key}_`));
  return ((hit ? daily[hit] : []) as (number | null)[]).map((v) =>
    v === null || !Number.isFinite(v) ? NaN : v,
  );
}

async function fetchDaily(p: GeoPoint): Promise<DailyClimate> {
  const params = new URLSearchParams({
    latitude: String(p.latitude),
    longitude: String(p.longitude),
    start_date: `${CLIMATE_START}-01-01`,
    end_date: `${CLIMATE_END}-12-31`,
    models: CLIMATE_MODEL,
    daily: "temperature_2m_max,temperature_2m_min,precipitation_sum",
  });
  const res = await fetch(`https://climate-api.open-meteo.com/v1/climate?${params}`);
  if (!res.ok) throw new Error(`climate data: ${res.status} ${res.statusText}`);
  const j = await res.json();
  const d = j.daily ?? {};
  return {
    time: d.time ?? [],
    tmax: pick(d, "temperature_2m_max"),
    tmin: pick(d, "temperature_2m_min"),
    precip: pick(d, "precipitation_sum"),
  };
}

const mean = (xs: number[]) => {
  const ok = xs.filter(Number.isFinite);
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : NaN;
};

export function rollingMean(xs: number[], window: number): number[] {
  const half = Math.floor(window / 2);
  return xs.map((_, i) => mean(xs.slice(Math.max(0, i - half), i + half + 1)));
}

// Summer = June–August in the north, December–February in the south
// (December counted towards the following year, so each summer is contiguous).
export function summerYear(date: string, southern: boolean): number | null {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  if (!southern) return m >= 6 && m <= 8 ? y : null;
  if (m === 12) return y + 1;
  return m <= 2 ? y : null;
}

export interface YearStats {
  years: number[];
  summerMax: number[];
  hotDays: number[];
  tropicalNights: number[];
  precipTotal: number[];
}

export function aggregateYears(d: DailyClimate, southern: boolean): YearStats {
  const years: number[] = [];
  for (let y = CLIMATE_START; y <= CLIMATE_END; y++) years.push(y);
  const idx = new Map(years.map((y, i) => [y, i]));
  const summer: number[][] = years.map(() => []);
  const hot = years.map(() => 0);
  const tropical = years.map(() => 0);
  const precip = years.map(() => 0);

  d.time.forEach((t, i) => {
    const yi = idx.get(Number(t.slice(0, 4)));
    if (yi !== undefined) {
      if (d.tmax[i] >= HOT_DAY_C) hot[yi] += 1;
      if (d.tmin[i] >= TROPICAL_NIGHT_C) tropical[yi] += 1;
      if (Number.isFinite(d.precip[i])) precip[yi] += d.precip[i];
    }
    const sy = summerYear(t, southern);
    const si = sy === null ? undefined : idx.get(sy);
    if (si !== undefined && Number.isFinite(d.tmax[i])) summer[si].push(d.tmax[i]);
  });

  return {
    years,
    summerMax: summer.map(mean),
    hotDays: hot,
    tropicalNights: tropical,
    precipTotal: precip,
  };
}

// Drop trailing years the model has no summer values for, so the series never
// ends in silent zeros.
export function trimEmptyYears(s: YearStats): YearStats {
  let n = s.years.length;
  while (n > 0 && !Number.isFinite(s.summerMax[n - 1])) n -= 1;
  return {
    years: s.years.slice(0, n),
    summerMax: s.summerMax.slice(0, n),
    hotDays: s.hotDays.slice(0, n),
    tropicalNights: s.tropicalNights.slice(0, n),
    precipTotal: s.precipTotal.slice(0, n),
  };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export async function fetchClimateDataset(p: GeoPoint): Promise<Dataset> {
  const daily = await fetchDaily(p);
  if (!daily.time.length) throw new Error("no climate data for this location");
  const s = trimEmptyYears(aggregateYears(daily, p.latitude < 0));
  const trend = rollingMean(s.summerMax, TREND_WINDOW);
  const src = "climate model";
  return {
    times: s.years.map(String),
    kind: "climate",
    channels: [
      channel("summer_tmax_trend", "Summer heat (trend)", "°C", src, trend.map(round1)),
      channel("summer_tmax", "Summer highs", "°C", src, s.summerMax.map(round1)),
      channel("hot_days", "Hot days ≥30°", "days", src, s.hotDays),
      channel("tropical_nights", "Tropical nights ≥20°", "nights", src, s.tropicalNights),
      channel("precip_year", "Yearly rain", "mm", src, s.precipTotal.map(Math.round)),
    ],
  };
}
