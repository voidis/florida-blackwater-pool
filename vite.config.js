import { defineConfig } from 'vite';

// A relative base lets the same build run at the domain root, under a GitHub
// Pages project path such as /florida-blackwater-pool/, and from a plain
// static server. The runtime builds its asset URLs from BASE_URL too.
export default defineConfig({
  base: './',
});
