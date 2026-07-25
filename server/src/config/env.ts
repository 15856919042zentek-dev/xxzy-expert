import { existsSync } from "node:fs";
import { resolve } from "node:path";
import dotenv from "dotenv";

export interface ServerEnvLoadResult {
  envPath: string;
  envLocalPath: string;
  loadedEnv: boolean;
  loadedEnvLocal: boolean;
}

export function loadServerEnv(rootDir = process.cwd()): ServerEnvLoadResult {
  const envPath = resolve(rootDir, ".env");
  const envLocalPath = resolve(rootDir, ".env.local");

  const loadedEnv = loadDotenvFile(envPath, false);
  const loadedEnvLocal = loadDotenvFile(envLocalPath, true);

  return {
    envPath,
    envLocalPath,
    loadedEnv,
    loadedEnvLocal
  };
}

function loadDotenvFile(path: string, override: boolean) {
  if (!existsSync(path)) {
    return false;
  }

  const result = dotenv.config({ path, override, quiet: true });
  return result.parsed !== undefined;
}
