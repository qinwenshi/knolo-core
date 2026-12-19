import { defineConfig } from 'vite';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  plugins: [{
    name: 'serve-ort-runtime',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url, 'http://localhost').pathname;
        const match = /^\/ort\/(ort-wasm-simd-threaded(?:\.jsep)?\.(?:mjs|wasm))$/.exec(path);
        if (!match) return next();
        const file = fileURLToPath(new URL('./public/ort/' + match[1], import.meta.url));
        res.setHeader('Content-Type', match[1].endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        createReadStream(file).on('error', () => { res.statusCode = 404; res.end(); }).pipe(res);
      });
    }
  }]
});
