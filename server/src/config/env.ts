import { existsSync, readFileSync } from "node:fs";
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
  const externalEnvKeys = new Set(Object.keys(process.env));

  const loadedEnv = loadDotenvFile(envPath, false);
  const loadedEnvLocal = loadEnvLocalFile(envLocalPath, externalEnvKeys);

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

function loadEnvLocalFile(path: string, externalEnvKeys: Set<string>) {
  if (!existsSync(path)) {
    return false;
  }

  const parsed = dotenv.parse(readFileSync(path));
  for (const [key, value] of Object.entries(parsed)) {
    if (!externalEnvKeys.has(key)) {
      process.env[key] = value;
    }
  }

  return true;
}
