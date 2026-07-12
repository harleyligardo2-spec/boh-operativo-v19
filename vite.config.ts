import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    root: './frontend',
    build: {
      outDir: '../dist',
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
