import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const appDirectory = path.dirname(fileURLToPath(import.meta.url));
const workspaceDirectory = path.resolve(appDirectory, '../..');

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, workspaceDirectory, '');
  const proxyTarget = environment.API_PROXY_TARGET || 'http://localhost:4000';

  return {
    envDir: workspaceDirectory,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(appDirectory, 'src'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: '0.0.0.0',
      port: 4173,
      strictPort: true,
    },
    build: {
      sourcemap: true,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              },
              {
                name: 'vendor',
                test: /node_modules[\\/]/,
              },
            ],
          },
        },
      },
    },
  };
});
