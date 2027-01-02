import { createApp } from "../src/http/app.js";
import { openDatabase } from "../src/db/open.js";
import { applyControlSchema } from "../src/db/schema.js";
import { controlConnection } from "../src/control/secrets.js";
import { setup } from "../src/scripts/setup.js";
import { closeOrganisationPools } from "../src/control/router.js";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

export interface TestServer {
  base: string;
  close: () => Promise<void>;
}

export async function startTestServer(): Promise<TestServer> {
  await setup();
  const control = await openDatabase(controlConnection());
  await applyControlSchema(control);
  const app = createApp(control);
  const server: Server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
      await closeOrganisationPools();
      await control.close();
    },
  };
}

export async function login(base: string, email: string, password: string, code = ""): Promise<Response> {
  return fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password, code }),
  });
}

export function cookieFrom(response: Response): string {
  const raw = response.headers.getSetCookie?.() ?? [];
  const header = raw[0] ?? response.headers.get("set-cookie") ?? "";
  return header.split(";")[0] ?? "";
}
