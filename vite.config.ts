import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { installArt, suggest } from './scripts/artInstall.ts';
import { stripInternalPlugin } from './scripts/stripInternal.ts';
import { ocrAssetsPlugin } from './scripts/ocrAssets.ts';

/**
 * Dev-only endpoint for the Art Studio "Install" button. Only answers requests
 * from this computer (loopback), never from other devices on the network, and
 * does not exist in the built website.
 */
function artInstallPlugin(): Plugin {
  const root = process.cwd();
  return {
    name: 'pokermans-art-install',
    apply: 'serve',
    // A manifest edit changes the whole catalog: reload the page cleanly instead of hot-patching.
    handleHotUpdate({ file, server }) {
      if (/ASSET_MANIFEST[^/]*\.csv$/.test(file)) {
        server.ws.send({ type: 'full-reload' });
        return [];
      }
    },
    configureServer(server) {
      server.middlewares.use('/__art', (req, res) => {
        const addr = req.socket.remoteAddress ?? '';
        const send = (code: number, body: unknown) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr)) return send(403, { error: 'Art install only works from this computer.' });
        const url = new URL(req.url ?? '/', 'http://local');
        if (req.method === 'GET' && url.pathname === '/ping') return send(200, { ok: true });
        if (req.method === 'GET' && url.pathname === '/suggest') return send(200, suggest(root, url.searchParams.get('name') ?? ''));
        if (req.method !== 'POST' || url.pathname !== '/install-batch') return send(404, { error: 'not found' });
        // One request for the whole batch: the page reloads as soon as the manifest changes.
        const LIMIT = 300 * 1024 * 1024;
        const chunks: Buffer[] = [];
        let size = 0;
        req.on('data', (c: Buffer) => { size += c.length; if (size <= LIMIT) chunks.push(c); });
        req.on('end', () => {
          if (size > LIMIT) return send(413, { error: 'Too much at once; install fewer files per batch.' });
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { items: { assetId: string; data: string; status?: string }[] };
            const results = (body.items ?? []).map((it) => installArt(root, new Uint8Array(Buffer.from(it.data, 'base64')), it.assetId, { status: it.status ?? 'approved' }));
            send(200, { results });
          } catch (e) { send(400, { error: String((e as Error).message) }); }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [stripInternalPlugin(), ocrAssetsPlugin(), react(), artInstallPlugin()],
  base: './',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
  },
} as any);
