import { createRepository, type ExpertRepository } from "./memory.js";
import { createPrismaRepository } from "./prisma.js";

export async function createRuntimeRepository(): Promise<ExpertRepository> {
  if (!process.env.EXPERT_DATABASE_URL) {
    return createRepository();
  }

  return createPrismaRepository();
}
