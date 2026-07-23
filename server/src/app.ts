import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";
import { applyExpertAction, summarizeWorkbench } from "./domain/workflow.js";
import { createRepository, type ExpertRepository } from "./repositories/memory.js";

const appointmentSchema = z.object({
  scheduledAt: z.string().min(1),
  preparationNote: z.string().optional()
});

const opinionSchema = z.object({
  diagnosisSuggestion: z.string().min(1),
  examinationSuggestion: z.string().optional(),
  treatmentSuggestion: z.string().min(1),
  referralSuggestion: z.string().optional(),
  riskNotice: z.string().optional(),
  followUpSuggestion: z.string().optional()
});

const profileSchema = z.object({
  hospital: z.string().min(1),
  department: z.string().min(1),
  title: z.string().min(1),
  specialties: z.array(z.string()).min(1),
  availableSlots: z.array(z.string()).default([])
});

export function buildServer(repository: ExpertRepository = createRepository()) {
  const app = Fastify({ logger: false });

  void app.register(cors, {
    origin: true
  });

  app.get("/health", async () => ({
    ok: true,
    service: "expert-api"
  }));

  app.post("/api/auth/wechat-login", async (request) => {
    const body = z.object({ code: z.string().min(1) }).parse(request.body);

    return {
      ...repository.session,
      wechatCodeReceived: body.code.length > 0,
      expiresIn: 7200
    };
  });

  app.get("/api/auth/me", async () => ({
    id: repository.session.id,
    role: repository.session.role,
    expert: repository.session.expert
  }));

  app.get("/api/workbench", async () => ({
    expert: repository.session.expert,
    ...summarizeWorkbench(repository.cases)
  }));

  app.get("/api/expert-invitations/:code", async (request, reply) => {
    const { code } = z.object({ code: z.string() }).parse(request.params);
    const invitation = repository.invitations.find((item) => item.inviteCode === code);

    if (!invitation) {
      return reply.code(404).send({ message: "Invitation not found" });
    }

    return invitation;
  });

  app.post("/api/expert-invitations/:code/claim", async (request, reply) => {
    const { code } = z.object({ code: z.string() }).parse(request.params);
    const invitation = repository.invitations.find((item) => item.inviteCode === code);

    if (!invitation) {
      return reply.code(404).send({ message: "Invitation not found" });
    }

    invitation.status = "claimed";
    repository.session.expert.status = "profile_submitted";

    return {
      invitation,
      expert: repository.session.expert
    };
  });

  app.post("/api/experts/:id/profile", async (request, reply) => {
    const { id } = z.object({ id: z.string() }).parse(request.params);
    if (id !== repository.session.expert.id) {
      return reply.code(404).send({ message: "Expert not found" });
    }

    const body = profileSchema.parse(request.body);
    repository.session.expert = {
      ...repository.session.expert,
      ...body,
      status: "under_review"
    };

    return repository.session.expert;
  });

  app.get("/api/cases", async (request) => {
    const query = z.object({ status: z.string().optional() }).parse(request.query);
    const items = query.status ? repository.cases.filter((item) => item.status === query.status) : repository.cases;

    return { items };
  });

  app.get("/api/cases/:id", async (request, reply) => {
    const caseItem = findCase(repository, request.params);
    if (!caseItem) {
      return reply.code(404).send({ message: "Case not found" });
    }

    return caseItem;
  });

  app.post("/api/cases/:id/request-more-info", async (request, reply) => {
    const result = updateCase(repository, request.params, (caseItem) =>
      applyExpertAction(caseItem, {
        type: "request_more_info",
        note: z.object({ note: z.string().min(1) }).parse(request.body).note
      })
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    return result;
  });

  app.post("/api/cases/:id/accept", async (request, reply) => {
    const result = updateCase(repository, request.params, (caseItem) =>
      applyExpertAction(caseItem, {
        type: "accept"
      })
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    return result;
  });

  app.post("/api/cases/:id/decline", async (request, reply) => {
    const result = updateCase(repository, request.params, (caseItem) =>
      applyExpertAction(caseItem, {
        type: "decline",
        reason: z.object({ reason: z.string().min(1) }).parse(request.body).reason
      })
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    return result;
  });

  app.post("/api/cases/:id/appointment", async (request, reply) => {
    const body = appointmentSchema.parse(request.body);
    const result = updateCase(repository, request.params, (caseItem) =>
      applyExpertAction(caseItem, {
        type: "confirm_appointment",
        ...body
      })
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    return result;
  });

  app.post("/api/cases/:id/expert-opinion", async (request, reply) => {
    const opinion = opinionSchema.parse(request.body);
    const result = updateCase(repository, request.params, (caseItem) =>
      applyExpertAction(caseItem, {
        type: "submit_opinion",
        opinion
      })
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    return result;
  });

  return app;
}

function findCase(repository: ExpertRepository, params: unknown) {
  const { id } = z.object({ id: z.string() }).parse(params);
  return repository.cases.find((item) => item.id === id);
}

function updateCase(
  repository: ExpertRepository,
  params: unknown,
  updater: (caseItem: ExpertRepository["cases"][number]) => ExpertRepository["cases"][number]
) {
  const { id } = z.object({ id: z.string() }).parse(params);
  const index = repository.cases.findIndex((item) => item.id === id);

  if (index === -1) {
    return undefined;
  }

  const current = repository.cases[index];
  if (!current) {
    return undefined;
  }

  const next = updater(current);
  repository.cases[index] = next;
  return next;
}
