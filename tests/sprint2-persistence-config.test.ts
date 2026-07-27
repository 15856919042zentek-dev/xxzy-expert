import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Sprint 2 Prisma persistence configuration", () => {
  it("defines an isolated expert PostgreSQL Prisma schema, migration, seed, and env example", () => {
    expect(existsSync("prisma/schema.prisma")).toBe(true);
    expect(existsSync("prisma/migrations/202607260001_sprint2_expert_persistence/migration.sql")).toBe(true);
    expect(existsSync("prisma/seed.ts")).toBe(true);

    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const envExample = readFileSync(".env.example", "utf8");
    const packageJson = readFileSync("package.json", "utf8");

    expect(schema).toContain('provider = "postgresql"');
    expect(schema).toContain("model ExpertSession");
    expect(schema).toContain("model InvitationQueueItem");
    expect(schema).toContain("model ExpertActionReceipt");
    expect(envExample).toContain("EXPERT_DATABASE_URL=");
    expect(packageJson).toContain("prisma:migrate");
    expect(packageJson).toContain("prisma:seed");
    expect(packageJson).toContain('"@prisma/client": "6.19.3"');
    expect(packageJson).toContain('"prisma": "6.19.3"');
  });
});
