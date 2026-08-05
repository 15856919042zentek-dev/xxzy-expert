import { describe, expect, it } from "vitest";
import { createRepository } from "../server/src/repositories/memory";
import { buildExpertSessionUpsert } from "../server/src/repositories/prisma";

describe("expert session persistence", () => {
  it("uses a stable expert session id and does not update the primary key on upsert", async () => {
    const repository = createRepository();
    const first = repository.createSession({
      role: "expert",
      token: "token-first",
      expert: { ...repository.session.expert, id: "expert-member-001" },
      memberStatus: "active",
      memberRoleType: "expert",
      mobile: "13912345678"
    });
    await repository.saveSession(first);
    const second = repository.createSession({
      role: "expert",
      token: "token-second",
      expert: first.expert,
      memberStatus: "active",
      memberRoleType: "expert",
      mobile: "13912345678"
    });

    expect(second.id).toBe(first.id);
    expect(repository.sessions.filter((item) => item.expert.id === "expert-member-001")).toHaveLength(1);

    const upsert = buildExpertSessionUpsert(second);
    expect(upsert.where).toEqual({ expertId: "expert-member-001" });
    expect(upsert.update).not.toHaveProperty("id");
    expect(upsert.create).toMatchObject({ id: first.id, expertId: "expert-member-001" });
  });
});
