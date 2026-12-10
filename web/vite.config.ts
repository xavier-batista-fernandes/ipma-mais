import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The app is served from the root of the Worker's domain. In development, Vite proxies the static
// data files and the API to `wrangler dev` (run `npm run data` at the root and `npm run dev` in
// worker/ first).
export default defineConfig({
    plugins: [react()],
    server: { proxy: { '/data': 'http://localhost:8787', '/v1': 'http://localhost:8787' } },
});
