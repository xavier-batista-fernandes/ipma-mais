import type { District, Municipality } from 'cartis';
import { daysToMatrix, monthsBetween, type ValueMatrix } from './query';

/** Shapes of the static data files and the `/v1` API (see docs/API.md). */
export type MetricId = 'et0' | 'tmax' | 'tmin' | 'tmean' | 'prec' | 'fire' | 'vhi' | 'smi';
export const METRIC_IDS: readonly MetricId[] = [
    'et0',
    'tmax',
    'tmin',
    'tmean',
    'prec',
    'fire',
    'vhi',
    'smi',
];

export const isMetricId = (value: unknown): value is MetricId =>
    METRIC_IDS.includes(value as MetricId);

export interface MetricInfo {
    id: MetricId;
    label: string;
    unit: string;
    firstDate: string | null;
    lastDate: string | null;
    domain: [number, number] | null;
    dates: string[];
}

export interface MunicipalityInfo {
    dico: string;
    name: Municipality;
    district: District;
}

export interface SourceStatus {
    lastSuccess?: string;
    latestDate?: string;
}

export interface ApiIndex {
    generatedAt: string;
    metrics: MetricInfo[];
    municipalities: MunicipalityInfo[];
    sources: Record<string, SourceStatus>;
}

export interface DayValues {
    date: string;
    values: Record<string, number>;
}

/** `[date, mean, min, max]`; min/max are null for the daily page source. */
export type SeriesRow = [string, number, number | null, number | null];

export interface Series {
    dico: string;
    rows: SeriesRow[];
}

/**
 * The data, as static files next to the app (`scripts/build-static.js`). Cloudflare serves them
 * without running the Worker or reading D1, so the app costs nothing against the free plan's
 * daily limits; the `/v1` API is for other programs.
 */
const BASE = '/data';
const cache = new Map<string, Promise<unknown>>();

class NotFound extends Error {}

function getJson<T>(path: string): Promise<T> {
    let request = cache.get(path);
    if (!request) {
        request = fetch(`${BASE}/${path}`).then((response) => {
            if (response.status === 404) throw new NotFound(`404 loading ${path}`);
            if (!response.ok) throw new Error(`${response.status} loading ${path}`);
            return response.json();
        });
        // Don't keep failures around, so a retry actually refetches.
        request.catch(() => cache.delete(path));
        cache.set(path, request);
    }
    return request as Promise<T>;
}

/** A missing file is an empty part, not an error (a month or a series without data). */
const orEmpty = <T>(request: Promise<T>, empty: T) =>
    request.catch((error) => {
        if (error instanceof NotFound) return empty;
        throw error;
    });

interface MonthFile {
    month: string;
    days: DayValues[];
}

/** One metric's days in one month (`YYYY-MM`); the timeline and queries share these. */
const getMonth = (metric: MetricId, month: string) =>
    orEmpty(getJson<MonthFile>(`${metric}/${month}.json`), { month, days: [] });

export const getIndex = () => getJson<ApiIndex>('index.json');

export async function getDay(metric: MetricId, date: string): Promise<DayValues> {
    const { days } = await getMonth(metric, date.slice(0, 7));
    const day = days.find((d) => d.date === date);
    if (!day) throw new Error(`No ${metric} data for ${date}`);
    return day;
}

/**
 * Every municipality's values for one metric over `periods` (see `query.ts`), read from the
 * month files that cover them. `periods` may overlap.
 */
export async function getValues(
    metric: MetricId,
    periods: [string, string][]
): Promise<ValueMatrix> {
    const months = new Set(periods.flatMap(([from, to]) => monthsBetween(from, to)));
    const files = await Promise.all([...months].map((month) => getMonth(metric, month)));
    const inside = (date: string) => periods.some(([from, to]) => from <= date && date <= to);
    return daysToMatrix(files.flatMap((file) => file.days).filter((day) => inside(day.date)));
}

/** A municipality's whole series: the history before this year, then this year's days. */
export async function getSeries(metric: MetricId, dico: string): Promise<Series> {
    const empty = { dico, rows: [] };
    const [history, recent] = await Promise.all(
        (['history', 'recent'] as const).map((part) =>
            orEmpty(getJson<Series>(`${metric}/series/${dico}/${part}.json`), empty)
        )
    );
    return { dico, rows: [...history.rows, ...recent.rows] };
}
