/**
 * Lets Node run the project's own TypeScript, unbuilt.
 *
 * Node strips the types by itself. What it does not know is this project's
 * `@/` prefix, or that an import may leave its extension off, or that
 * `server-only` is a note to the bundler and not a module with anything in it.
 */
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src");

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    // Next's own entry points, which are files and not a listed set of exports.
    if (/^next\/(server|headers)$/.test(specifier)) return next(`${specifier}.js`, context);
    let file = null;
    if (specifier.startsWith("@/")) file = path.join(SRC, specifier.slice(2));
    else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      file = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    if (file && !existsSync(file) && existsSync(`${file}.ts`)) {
      return next(pathToFileURL(`${file}.ts`).href, context);
    }
    if (file && specifier.startsWith("@/")) return next(pathToFileURL(file).href, context);
    return next(specifier, context);
  },
});
