// Serves verified dist/ locally by executing the generated Pages Worker with a local static-asset binding.
// Not responsible for deployment, TLS, Cloudflare edge semantics or rebuilding the site.
// Entry point for pnpm preview; Cloudflare Pages previews remain authoritative for host behavior.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(websiteRoot, "dist");
const port = Number(process.env.PORT ?? 4321);
const host = process.env.HOST ?? "127.0.0.1";

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/ is missing. Run pnpm build before pnpm preview.");
  process.exit(1);
}
const workerPath = join(dist, "_worker.js");
if (!existsSync(workerPath)) {
  console.error("dist/_worker.js is missing. Run pnpm build before pnpm preview.");
  process.exit(1);
}
const { default: worker } = (await import(
  `${pathToFileURL(workerPath).href}?v=${statSync(workerPath).mtimeMs}`
)) as {
  default: {
    fetch(
      request: Request,
      env: { ASSETS: { fetch(request: Request): Promise<Response> } },
    ): Promise<Response>;
  };
};

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".toml": "application/toml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".woff2": "font/woff2",
};

const globalHeaders: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function safeFile(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = normalize(decoded)
    .replace(/^(\.\.[/\\])+/, "")
    .replace(/^[/\\]+/, "");
  const candidate = resolve(dist, relative);
  if (candidate !== dist && !candidate.startsWith(`${dist}/`)) return null;
  return candidate;
}

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(`${text}\n`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...globalHeaders, ...extra },
  });
}

async function assetFetch(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return plain(405, "Method not allowed.", { Allow: "GET, HEAD" });
  }
  let file = safeFile(pathname);
  if (!file) return plain(400, "Bad request path.");
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!pathname.endsWith("/")) {
      return new Response(null, {
        status: 308,
        headers: { Location: `${pathname}/${url.search}`, ...globalHeaders },
      });
    }
    file = join(file, "index.html");
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    const notFound = join(dist, "404.html");
    const body = existsSync(notFound) ? readFileSync(notFound) : Buffer.from("Not found\n");
    return new Response(body, {
      status: 404,
      headers: {
        "Content-Type": existsSync(notFound)
          ? "text/html; charset=utf-8"
          : "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        ...globalHeaders,
      },
    });
  }
  const ext = extname(file).toLowerCase();
  const immutable = pathname.startsWith("/_astro/");
  return new Response(request.method === "HEAD" ? null : readFileSync(file), {
    status: 200,
    headers: {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
      ...globalHeaders,
    },
  });
}

const server = createServer((request, response) => {
  void (async () => {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (method !== "GET" && method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD", ...globalHeaders }).end();
      return;
    }
    try {
      const workerRequest = new Request(url.href, {
        method,
        headers: { Accept: request.headers.accept ?? "*/*" },
      });
      const result = await worker.fetch(workerRequest, { ASSETS: { fetch: assetFetch } });
      const headers: Record<string, string> = {};
      result.headers.forEach((value, key) => {
        headers[key] = value;
      });
      for (const [key, value] of Object.entries(globalHeaders)) {
        if (!Object.keys(headers).some((existing) => existing.toLowerCase() === key.toLowerCase()))
          headers[key] = value;
      }
      const body = method === "HEAD" ? null : Buffer.from(await result.arrayBuffer());
      response.writeHead(result.status, headers);
      response.end(body ?? undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8", ...globalHeaders });
      response.end(`Preview Worker error: ${message}\n`);
    }
  })();
});

server.listen(port, host, () => {
  console.log(`Preview server for dist/ at http://${host}:${port}`);
  console.log(
    "This local server executes the generated Pages Worker for exact TOML routes, task synonym redirects and current comparison pages.",
  );
  console.log("Cloudflare Pages previews remain authoritative for host-specific HTTP behavior.");
});
