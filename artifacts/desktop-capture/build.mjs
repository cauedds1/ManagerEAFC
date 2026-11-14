/**
 * Two different targets, two different builds.
 *
 * The main process and the preload run in Node and are compiled by tsc as
 * CommonJS. The renderer cannot: it runs in a sandboxed window with no
 * `require`, so its imports have to be resolved ahead of time. esbuild bundles
 * it into a single self-contained script instead.
 */
import { build } from "esbuild";
import { existsSync, cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const out = join(root, "dist", "renderer");
mkdirSync(out, { recursive: true });

for (const name of ["settings", "hud"]) {
  await build({
    entryPoints: [join(root, "src", "renderer", `${name}.ts`)],
    outfile: join(out, `${name}.js`),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    sourcemap: true,
  });
  cpSync(join(root, "src", "renderer", `${name}.html`), join(out, `${name}.html`));
}

// The tray loads these at runtime from a path relative to __dirname, and a
// packaged app has no src/ or build/ to reach into — only what landed in dist.
for (const icon of ["icon.png", "icon.ico"]) {
  const from = join(root, "build", icon);
  if (existsSync(from)) cpSync(from, join(root, "dist", icon));
}
console.log("renderer → dist/renderer");
