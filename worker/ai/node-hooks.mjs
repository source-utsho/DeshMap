// Lets the AI scripts and worker import the server-side data layer outside Next.js.
// `src/lib/data` starts with `import 'server-only'`, a marker that Next.js resolves itself; plain
// Node has no such package, so it is answered here with an empty module (vitest does the same with
// an alias, vitest.config.ts). Loaded with: tsx --import ./worker/ai/node-hooks.mjs <script>

import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export%20%7B%7D%3B', shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
