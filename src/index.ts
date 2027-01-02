import { config } from "./config.js";
import { openDatabase } from "./db/open.js";
import { applyControlSchema } from "./db/schema.js";
import { controlConnection } from "./control/secrets.js";
import { createApp } from "./http/app.js";

const control = await openDatabase(controlConnection());
await applyControlSchema(control);
const app = createApp(control);
app.listen(config.port, "0.0.0.0", () => {
  process.stdout.write(`Tenant InfoSys listening on ${config.port}\n`);
});
