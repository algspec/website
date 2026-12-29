// Serves the verified dist/ locally with the generated redirect, header and 404 behavior for preview testing.
// Not responsible for deployment, TLS, Cloudflare edge semantics or rebuilding the site.
// Entry point for pnpm preview; Cloudflare Pages previews remain authoritative for host behavior.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Snapshot } from "../src/lib/types.ts";

const websiteRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(websiteRoot, "dist");
const snapshotPath = join(websiteRoot, "build", "snapshot", "snapshot.json");
const port = Number(process.env.PORT ?? 4321);
const host = process.env.HOST ?? "127.0.0.1";

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/ is missing. Run pnpm build before pnpm preview.");
  process.exit(1);
}
const snapshot = existsSync(snapshotPath)
  ? (JSON.parse(readFileSync(snapshotPath, "utf8")) as Snapshot)
  : null;
const aliases = new Map<string, string | null>();
const pinned = new Map<string, { fileName: string }>();
if (snapshot) {
  for (const catalog of snapshot.catalog) aliases.set(catalog.aliasPath, catalog.aliasTarget);
  for (const release of snapshot.releases)
    pinned.set(release.tomlPath, { fileName: release.fileName });
}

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

const globalHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(`${text}\n`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", ...globalHeaders, ...extra },
  });
}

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

const server = createServer((request, response) => {
  void (async () => {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const pathname = url.pathname;

    if (method !== "GET" && method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD", ...globalHeaders }).end();
      return;
    }

    const send = (result: Response): void => {
      void (async () => {
        const headers: Record<string, string> = {};
        result.headers.forEach((value, key) => {
          headers[key] = value;
        });
        for (const [key, value] of Object.entries(globalHeaders)) {
          if (
            !Object.keys(headers).some((existing) => existing.toLowerCase() === key.toLowerCase())
          )
            headers[key] = value;
        }
        const body = method === "HEAD" ? null : Buffer.from(await result.arrayBuffer());
        response.writeHead(result.status, headers);
        response.end(body ?? undefined);
      })();
    };

    if (aliases.has(pathname)) {
      const target = aliases.get(pathname);
      if (!target) {
        send(
          plain(404, "No current recommendation exists for this algorithm.", {
            "Cache-Control": "no-store",
          }),
        );
        return;
      }
      send(
        new Response(null, {
          status: 302,
          headers: { Location: target, "Cache-Control": "no-store", ...globalHeaders },
        }),
      );
      return;
    }

    if (pathname.startsWith("/specs/") && pathname.endsWith(".toml")) {
      const metadata = pinned.get(pathname);
      if (!metadata) {
        send(plain(404, "No such specification download.", { "Cache-Control": "no-store" }));
        return;
      }
      const file = safeFile(pathname);
      if (!file || !existsSync(file)) {
        send(plain(404, "Pinned specification file is missing."));
        return;
      }
      const bytes = readFileSync(file);
      send(
        new Response(method === "HEAD" ? null : bytes, {
          status: 200,
          headers: {
            "Content-Type": "application/toml",
            "Content-Disposition": `attachment; filename="${metadata.fileName}"`,
            "Cache-Control": "public, max-age=31536000, immutable",
            ...globalHeaders,
          },
        }),
      );
      return;
    }

    let file = safeFile(pathname);
    if (!file) {
      send(plain(400, "Bad request path."));
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!pathname.endsWith("/")) {
        send(
          new Response(null, {
            status: 308,
            headers: { Location: `${pathname}/${url.search}`, ...globalHeaders },
          }),
        );
        return;
      }
      file = join(file, "index.html");
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      const notFound = join(dist, "404.html");
      const body = existsSync(notFound) ? readFileSync(notFound) : Buffer.from("Not found\n");
      send(
        new Response(method === "HEAD" ? null : body, {
          status: 404,
          headers: {
            "Content-Type": existsSync(notFound)
              ? "text/html; charset=utf-8"
              : "text/plain; charset=utf-8",
            "Cache-Control": "no-cache",
            ...globalHeaders,
          },
        }),
      );
      return;
    }
    const ext = extname(file).toLowerCase();
    const immutable = pathname.startsWith("/_astro/");
    send(
      new Response(method === "HEAD" ? null : readFileSync(file), {
        status: 200,
        headers: {
          "Content-Type": MIME[ext] ?? "application/octet-stream",
          "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache",
          ...globalHeaders,
        },
      }),
    );
  })();
});

server.listen(port, host, () => {
  console.log(`Preview server for dist/ at http://${host}:${port}`);
  console.log(
    "This local server mirrors exact alias redirects, pinned headers, no-store missing aliases and real 404 responses.",
  );
  console.log("Cloudflare Pages previews remain authoritative for host-specific HTTP behavior.");
});
