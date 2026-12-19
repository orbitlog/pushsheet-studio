import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { localChat } from './local-chat';

export default defineConfig({
  base: './',
  plugins: [vue(), localChat()],
  test: { environment: 'jsdom', include: ['tests/**/*.test.ts'] },
  build: { chunkSizeWarningLimit: 700 },
});
