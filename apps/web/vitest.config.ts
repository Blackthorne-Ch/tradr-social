import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['src/**/*.test.ts'], testTimeout: 20000 }, resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } } });
