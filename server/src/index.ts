import "dotenv/config";
import { buildServer } from "./app.js";

const port = Number(process.env.EXPERT_API_PORT ?? 4013);
const host = process.env.EXPERT_API_HOST ?? "127.0.0.1";

const app = buildServer();

try {
  await app.listen({ host, port });
  app.log.info(`Expert API listening on http://${host}:${port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
