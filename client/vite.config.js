import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode static` produces one self-contained HTML file (clickable demo, no server).
export default defineConfig(({ mode }) => ({
  plugins: mode === 'static' ? [react(), viteSingleFile()] : [react()],
  build: mode === 'static' ? { outDir: 'dist-static', chunkSizeWarningLimit: 5000 } : { chunkSizeWarningLimit: 1500 },
  server: { port: 5173, proxy: { '/api': 'http://localhost:5000' } },
}));
