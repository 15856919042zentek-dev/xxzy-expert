import { buildServer, type BuildServerOptions } from "../../server/src/app";
import type { ExpertRepository } from "../../server/src/repositories/memory";

export function buildTestServer(repository?: ExpertRepository, options: BuildServerOptions = {}) {
  return buildServer(repository, { ...options, requireSessionAuth: false });
}
