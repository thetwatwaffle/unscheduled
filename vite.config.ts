// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from 'vite';
import path from 'node:path';
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import { splitRoute } from "./src/route-splitting";

// Server-only environment hydration; never include these keys in client defines.
Object.assign(process.env, loadEnv(process.env['NODE_ENV'] === 'production' ? 'production' : 'development', process.cwd(), ''));

export default defineConfig({
  vite: {
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{
              name: "reflect-metadata",
              test: /node_modules[\\/]reflect-metadata[\\/]/,
              priority: 1000,
            }],
          },
        },
      },
    },
    plugins: [mcpPlugin(), {
      name: "matrix-browser-event-emitter",
      enforce: "pre",
      resolveId(source) {
        // Run before Vite replaces Node's events module with an empty browser shim.
        if (source === "events" || source === "node:events") return path.resolve(process.cwd(), "node_modules/events/events.js");
        return undefined;
      },
    }],
    resolve: { alias: [
      { find: 'entities/lib/decode.js', replacement: path.resolve(process.cwd(), 'node_modules/entities/lib/decode.js') },
      { find: 'entities/lib/encode.js', replacement: path.resolve(process.cwd(), 'node_modules/entities/lib/encode.js') },
      { find: /^entities$/, replacement: path.resolve(process.cwd(), 'node_modules/entities') },
    ] },
  },
  tanstackStart: {
    router: { codeSplittingOptions: { splitBehavior: splitRoute } },
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
