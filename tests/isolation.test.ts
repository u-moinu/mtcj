import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { cookieFrom, login, startTestServer, type TestServer } from "./helpers.js";

async function signedIn(base: string, email: string, password: string): Promise<string> {
  const response = await login(base, email, password);
  assert.equal(response.status, 302);
  return cookieFrom(response);
}

describe("operator isolation", () => {
  let server: TestServer;

  before(async () => {
    server = await startTestServer();
  });

  after(async () => {
    await server.close();
  });

  it("keeps each operator on its own tenant list", async () => {
    const harbour = await signedIn(server.base, "layla.rahman@harbourline.example", "Harbourline!234");
    const cedar = await signedIn(server.base, "omar.nasser@cedargate.example", "Cedargate!234");

    const harbourTenants = await fetch(`${server.base}/api/tenants`, { headers: { cookie: harbour } });
    const cedarTenants = await fetch(`${server.base}/api/tenants`, { headers: { cookie: cedar } });
    const harbourBody = (await harbourTenants.json()) as { tenants: { brand: string; occupancyId: string }[] };
    const cedarBody = (await cedarTenants.json()) as { tenants: { brand: string; occupancyId: string }[] };

    assert.ok(harbourBody.tenants.some((row) => row.brand === "Saffron Table"));
    assert.ok(!harbourBody.tenants.some((row) => row.brand === "Gate Books"));
    assert.ok(cedarBody.tenants.some((row) => row.brand === "Gate Books"));
    assert.ok(!cedarBody.tenants.some((row) => row.brand === "Saffron Table"));

    const cedarSession = await fetch(`${server.base}/api/session`, { headers: { cookie: cedar } });
    const cedarSessionBody = (await cedarSession.json()) as { organisation: string };
    assert.equal(cedarSessionBody.organisation, "Cedar Gate Properties");

    const stolen = await fetch(`${server.base}/api/tenants/${harbourBody.tenants[0].occupancyId}`, {
      headers: { cookie: cedar },
    });
    assert.equal(stolen.status, 404);

    const search = await fetch(`${server.base}/api/search?q=Saffron`, { headers: { cookie: cedar } });
    const searchBody = (await search.json()) as { hits: { title: string }[] };
    assert.equal(searchBody.hits.length, 0);
  });

  it("blocks a mall outside the user assignment", async () => {
    const nora = await signedIn(server.base, "nora.karim@harbourline.example", "Harbourline!234");
    const session = await fetch(`${server.base}/api/session`, { headers: { cookie: nora } });
    const body = (await session.json()) as { mall: string };
    assert.equal(body.mall, "Creek Galleria");

    const tenants = await fetch(`${server.base}/api/tenants`, { headers: { cookie: nora } });
    const tenantBody = (await tenants.json()) as { tenants: { brand: string }[] };
    assert.ok(tenantBody.tenants.some((row) => row.brand === "Creek Florist"));
    assert.ok(!tenantBody.tenants.some((row) => row.brand === "Saffron Table"));

    const harbour = await signedIn(server.base, "layla.rahman@harbourline.example", "Harbourline!234");
    const marina = await fetch(`${server.base}/api/tenants`, { headers: { cookie: harbour } });
    const marinaBody = (await marina.json()) as { tenants: { occupancyId: string; brand: string }[] };
    const saffron = marinaBody.tenants.find((row) => row.brand === "Saffron Table");
    assert.ok(saffron);

    const blocked = await fetch(`${server.base}/api/tenants/${saffron!.occupancyId}`, { headers: { cookie: nora } });
    assert.equal(blocked.status, 404);

    const mallsPage = await fetch(`${server.base}/`, { headers: { cookie: nora } });
    const html = await mallsPage.text();
    assert.match(html, /Creek Galleria/);
    assert.doesNotMatch(html, /Marina Quay/);
  });
});
