// Exercises the five stable edition URLs through the built Pages Worker.
// The specs suite checks the source links independently of these public HTTP contracts.
import { expect, test } from "@playwright/test";

const aliases = [
  ["/formats/latest/", /^\/formats\/\d+\.\d+\/$/],
  ["/formats/latest/Algorithm-Specification.md", /^\/formats\/\d+\.\d+\/standard\.md$/],
  ["/capabilities/latest/", /^\/capabilities\/\d+\.\d+\.\d+\/$/],
  [
    "/capabilities/latest/AlgSpec-Capabilities.md",
    /^\/capabilities\/(\d+\.\d+\.\d+)\/AlgSpec-Capabilities-\1\.md$/,
  ],
  ["/capabilities/latest/capabilities.json", /^\/capabilities\/\d+\.\d+\.\d+\/capabilities\.json$/],
] as const;

for (const [alias, destination] of aliases) {
  test(`${alias} — GET and HEAD — return one uncached redirect to an existing edition`, async ({
    request,
  }) => {
    const get = await request.get(alias, { maxRedirects: 0 });
    const head = await request.head(alias, { maxRedirects: 0 });
    expect(get.status()).toBe(302);
    const location = get.headers().location ?? "";
    expect(location).toMatch(destination);
    expect(get.headers()["cache-control"]).toBe("no-store");
    expect(head.status()).toBe(302);
    expect(head.headers().location).toBe(location);
    expect(head.headers()["cache-control"]).toBe("no-store");
    expect((await request.get(location, { maxRedirects: 0 })).status()).toBe(200);
  });
}
