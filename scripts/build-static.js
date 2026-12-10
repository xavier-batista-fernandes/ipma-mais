/**
 * Writes the data the app reads as static JSON files under `web/dist/data/`, next to the built
 * app, so Cloudflare serves them as static assets: free, unlimited, and without running the
 * Worker or reading D1 (see `run_worker_first` in worker/wrangler.jsonc).
 *
 *   node scripts/build-static.js [--out web/dist/data]
 *
 * Run it after `npm run build` in web/ (Vite empties web/dist). Layout, also in docs/API.md:
 *
 *   data/index.json                              same as /v1/index
 *   data/{metric}/{YYYY-MM}.json                 { month, days: [{ date, values: { dico: mean } }] }
 *   data/{metric}/series/{dico}/history.json     { dico, rows: [[date, mean, min, max]] } before
 *                                                 the year of the metric's newest day
 *   data/{metric}/series/{dico}/recent.json      the same, from 1 January of that year on
 *
 * A series is split so that a daily collection changes only the small `recent` files and the
 * month being collected, which keeps each deploy's upload small. Municipalities without data
 * for a metric get no series files (the app reads a 404 as an empty series).
 */
import fs from 'fs';
import path from 'path';
import { parseArgs } from 'util';
import { buildApi } from '../lib/api.js';

const DEFAULT_OUT = path.join(import.meta.dirname, '..', 'web', 'dist', 'data');

/** Every static file as `[relative path, JSON value]`, from `buildApi()`'s result. */
export function* staticFiles({ index, metrics }) {
    yield ['index.json', index];

    for (const [metric, { days, dates }] of Object.entries(metrics)) {
        const months = new Map();
        for (const date of dates) {
            const month = date.slice(0, 7);
            if (!months.has(month)) months.set(month, []);
            months.get(month).push({ date, values: days.get(date).mean });
        }
        for (const [month, list] of months)
            yield [`${metric}/${month}.json`, { month, days: list }];

        const lastDate = dates.at(-1);
        if (!lastDate) continue;
        const split = `${lastDate.slice(0, 4)}-01-01`;
        const series = new Map();
        for (const date of dates) {
            const { mean, detail } = days.get(date);
            for (const [dico, value] of Object.entries(mean)) {
                const [min = null, max = null] = detail[dico] ?? [];
                if (!series.has(dico)) series.set(dico, { history: [], recent: [] });
                series.get(dico)[date < split ? 'history' : 'recent'].push([date, value, min, max]);
            }
        }
        for (const [dico, parts] of [...series].sort(([a], [b]) => a.localeCompare(b))) {
            for (const part of ['history', 'recent']) {
                if (parts[part].length === 0) continue;
                yield [`${metric}/series/${dico}/${part}.json`, { dico, rows: parts[part] }];
            }
        }
    }
}

export function writeStatic(api, out) {
    fs.rmSync(out, { recursive: true, force: true });
    let files = 0;
    let bytes = 0;
    for (const [file, value] of staticFiles(api)) {
        const target = path.join(out, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const body = JSON.stringify(value);
        fs.writeFileSync(target, body);
        files++;
        bytes += body.length;
    }
    return { files, bytes };
}

function main() {
    const { values: args } = parseArgs({ options: { out: { type: 'string' } } });
    const out = path.resolve(args.out ?? DEFAULT_OUT);
    const { files, bytes } = writeStatic(buildApi(), out);
    console.log(`Wrote ${files} file(s), ${(bytes / 1e6).toFixed(1)} MB, to ${out}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
