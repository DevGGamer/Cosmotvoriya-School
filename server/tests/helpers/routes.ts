import type { Express } from 'express';

export interface DiscoveredRoute {
  method: string;
  path: string;
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: Layer[] };
  regexp?: RegExp & { fast_slash?: boolean };
}

/** Turn an Express 4 mount regexp (e.g. /^\/users\/?(?=\/|$)/i) back into "/users". */
function mountPath(layer: Layer): string {
  const re = layer.regexp;
  if (!re || re.fast_slash) return '';
  const path = re.source
    .replace(/^\^/, '')
    .replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replace(/\\\//g, '/');
  if (/[()[\]*+?$^]/.test(path)) throw new Error(`Cannot read mount path from ${re.source}`);
  return path;
}

/** Every "METHOD /path" an Express app serves, read from its router stack. */
export function listRoutes(app: Express): DiscoveredRoute[] {
  const out: DiscoveredRoute[] = [];
  const walk = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        const full = `${prefix}${layer.route.path}`.replace(/\/$/, '') || '/';
        for (const method of Object.keys(layer.route.methods)) {
          if (method === '_all') continue;
          out.push({ method: method.toUpperCase(), path: full });
        }
      } else if (layer.handle?.stack) {
        walk(layer.handle.stack, prefix + mountPath(layer));
      }
    }
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  walk((app as any)._router.stack, '');
  return out;
}
