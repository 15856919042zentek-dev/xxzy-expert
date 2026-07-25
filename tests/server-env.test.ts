import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadServerEnv } from "../server/src/config/env";

describe("server environment loading", () => {
  it("explicitly loads repository-root .env.local values for local service startup", () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "xxzy-expert-env-"));
    const originalCwd = process.cwd();
    const originalDoctorUrl = process.env.DOCTOR_API_BASE_URL;
    const originalToken = process.env.X_INTERNAL_SERVICE_TOKEN;

    writeFileSync(
      join(tempRoot, ".env.local"),
      [
        "DOCTOR_API_BASE_URL=http://127.0.0.1:4101",
        "X_INTERNAL_SERVICE_TOKEN=local-test-token",
        ""
      ].join("\n")
    );

    delete process.env.DOCTOR_API_BASE_URL;
    delete process.env.X_INTERNAL_SERVICE_TOKEN;
    process.chdir(tempRoot);

    try {
      const result = loadServerEnv();

      expect(result.envLocalPath).toBe(join(process.cwd(), ".env.local"));
      expect(process.env.DOCTOR_API_BASE_URL).toBe("http://127.0.0.1:4101");
      expect(process.env.X_INTERNAL_SERVICE_TOKEN).toBe("local-test-token");
    } finally {
      process.chdir(originalCwd);
      restoreEnv("DOCTOR_API_BASE_URL", originalDoctorUrl);
      restoreEnv("X_INTERNAL_SERVICE_TOKEN", originalToken);
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it("preserves external env values while letting .env.local override .env defaults", () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "xxzy-expert-env-priority-"));
    const originalCwd = process.cwd();
    const originalDoctorUrl = process.env.DOCTOR_API_BASE_URL;
    const originalExpertUrl = process.env.EXPERT_API_BASE_URL;
    const originalToken = process.env.X_INTERNAL_SERVICE_TOKEN;

    writeFileSync(
      join(tempRoot, ".env"),
      [
        "DOCTOR_API_BASE_URL=http://127.0.0.1:5101",
        "EXPERT_API_BASE_URL=http://127.0.0.1:5102",
        "X_INTERNAL_SERVICE_TOKEN=env-token",
        ""
      ].join("\n")
    );
    writeFileSync(
      join(tempRoot, ".env.local"),
      [
        "DOCTOR_API_BASE_URL=http://127.0.0.1:4101",
        "EXPERT_API_BASE_URL=http://127.0.0.1:4102",
        "X_INTERNAL_SERVICE_TOKEN=local-token",
        ""
      ].join("\n")
    );

    delete process.env.DOCTOR_API_BASE_URL;
    delete process.env.EXPERT_API_BASE_URL;
    process.env.X_INTERNAL_SERVICE_TOKEN = "external-token";
    process.chdir(tempRoot);

    try {
      loadServerEnv();

      expect(process.env.DOCTOR_API_BASE_URL).toBe("http://127.0.0.1:4101");
      expect(process.env.EXPERT_API_BASE_URL).toBe("http://127.0.0.1:4102");
      expect(process.env.X_INTERNAL_SERVICE_TOKEN).toBe("external-token");
    } finally {
      process.chdir(originalCwd);
      restoreEnv("DOCTOR_API_BASE_URL", originalDoctorUrl);
      restoreEnv("EXPERT_API_BASE_URL", originalExpertUrl);
      restoreEnv("X_INTERNAL_SERVICE_TOKEN", originalToken);
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});

function restoreEnv(key: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}
