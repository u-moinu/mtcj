import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { cookieFrom, login, startTestServer, type TestServer } from "./helpers.js";

describe("sign-in", () => {
  let server: TestServer;

  before(async () => {
    server = await startTestServer();
  });

  after(async () => {
    await server.close();
  });

  it("shows no operator data on the signed-out screen", async () => {
    const response = await fetch(`${server.base}/login`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /Tenant InfoSys/);
    assert.match(html, /Work email/);
    assert.doesNotMatch(html, /Harbourline/);
    assert.doesNotMatch(html, /Marina Quay/);
    assert.doesNotMatch(html, /Saffron Table/);
  });

  it("rejects a wrong password", async () => {
    const response = await login(server.base, "layla.rahman@harbourline.example", "wrong-password");
    assert.equal(response.status, 401);
    const html = await response.text();
    assert.match(html, /Sign-in failed/);
    assert.equal(cookieFrom(response), "");
  });

  it("signs in a local account and opens the dashboard", async () => {
    const response = await login(server.base, "layla.rahman@harbourline.example", "Harbourline!234");
    assert.equal(response.status, 302);
    const cookie = cookieFrom(response);
    assert.match(cookie, /mtcj_session=/);
    const dashboard = await fetch(`${server.base}/`, { headers: { cookie } });
    const html = await dashboard.text();
    assert.equal(dashboard.status, 200);
    assert.match(html, /Harbourline Malls/);
    assert.match(html, /<p class="scope">Marina Quay<\/p>/);
    assert.match(html, /Occupied units/);
    assert.match(html, /Layla Rahman/);
    assert.doesNotMatch(html, /127\.0\.0\.1/);
    assert.doesNotMatch(html, /mtcj_org_/);
    assert.doesNotMatch(html, /password/i);
  });

  it("requires a session for mall screens", async () => {
    const response = await fetch(`${server.base}/tenants`, { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/login");
  });
});
