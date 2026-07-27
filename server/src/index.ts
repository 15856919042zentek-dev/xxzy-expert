import { buildServer } from "./app.js";
import { loadServerEnv } from "./config/env.js";
import { createRuntimeRepository } from "./repositories/runtime.js";

loadServerEnv();

const port = Number(process.env.EXPERT_API_PORT ?? 4102);
const host = process.env.EXPERT_API_HOST ?? "127.0.0.1";

const app = buildServer(await createRuntimeRepository());

try {
  await app.listen({ host, port });
  app.log.info(`Expert API listening on http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
