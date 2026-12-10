/**
 * The static data files under /data/ (scripts/build-static.js), read through the ASSETS binding.
 * Reading them costs no D1 rows and, unlike D1, isn't limited per day on the free plan, so the
 * pages and the API's single-day and series routes use them; D1 only serves ranges and stats.
 */

/** One metric's days in one month: `data/{metric}/{YYYY-MM}.json`. */
export interface MonthFile {
    month: string;
    days: { date: string; values: Record<string, number> }[];
}

/** One part of a municipality's series: `data/{metric}/series/{dico}/{history,recent}.json`. */
export interface SeriesFile {
    dico: string;
    rows: [string, number, number | null, number | null][];
}

/** The parsed file at `data/{path}`, or null when there is none. */
export async function readStatic<T>(assets: Fetcher, path: string): Promise<T | null> {
    const response = await assets.fetch(new Request(`https://assets.local/data/${path}`));
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${response.status} reading data/${path}`);
    return (await response.json()) as T;
}

export const readMonth = (assets: Fetcher, metric: string, month: string) =>
    readStatic<MonthFile>(assets, `${metric}/${month}.json`);

/** A municipality's whole series (history, then this year), or null when it has none. */
export async function readSeries(
    assets: Fetcher,
    metric: string,
    dico: string
): Promise<SeriesFile['rows'] | null> {
    const parts = await Promise.all(
        ['history', 'recent'].map((part) =>
            readStatic<SeriesFile>(assets, `${metric}/series/${dico}/${part}.json`)
        )
    );
    if (parts.every((part) => part === null)) return null;
    return parts.flatMap((part) => part?.rows ?? []);
}
