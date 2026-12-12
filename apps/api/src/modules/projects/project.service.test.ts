import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  createProjectInputSchema,
  listProjectsQuerySchema,
  updateProjectInputSchema,
} from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import {
  archiveProject,
  createProject,
  getProject,
  listProjects,
  updateProject,
} from "./project.service.js";

test("project lifecycle persists ordered scenes and immutable versions", async () => {
  await prisma.$connect();

  const titlePrefix = `integration-${randomUUID()}`;
  let projectId: string | undefined;

  try {
    const created = await createProject(createProjectInputSchema.parse({
      title: titlePrefix,
      description: "Project created by the API integration test.",
      scenes: [
        {
          title: "Opening hook",
          headline: "A WEBSITE CAN MANIPULATE AI",
          narration: "An agent reads untrusted external content.",
          visualType: "KINETIC_TYPOGRAPHY",
          durationSeconds: 6,
        },
        {
          title: "Protection",
          headline: "LIMIT PERMISSIONS",
          narration: "Require approval for sensitive actions.",
          visualType: "ANIMATED_INTERFACE",
          durationSeconds: 5,
        },
      ],
    }));

    projectId = created.id;
    assert.equal(created.scenes.length, 2);
    assert.equal(created.scenes[0]?.position, 0);
    assert.equal(created.scenes[1]?.position, 1);

    const initialDetail = await getProject(created.id);
    assert.equal(initialDetail.versions[0]?.version, 1);

    await updateProject(created.id, updateProjectInputSchema.parse({
      title: `${titlePrefix}-updated`,
      scenes: [
        {
          title: "Single revised scene",
          headline: "REVIEW BEFORE YOU ACT",
          visualType: "DIAGRAM",
          durationSeconds: 8,
        },
      ],
    }));

    const updatedDetail = await getProject(created.id);
    assert.equal(updatedDetail.title, `${titlePrefix}-updated`);
    assert.equal(updatedDetail.scenes.length, 1);
    assert.equal(updatedDetail.scenes[0]?.position, 0);
    assert.deepEqual(
      updatedDetail.versions.map((item) => item.version),
      [2, 1],
    );

    const activeProjects = await listProjects(listProjectsQuerySchema.parse({
      q: titlePrefix,
      page: "1",
      pageSize: "10",
    }));
    assert.equal(activeProjects.pagination.total, 1);

    await archiveProject(created.id);
    await assert.rejects(
      () => getProject(created.id),
      (error: unknown) => error instanceof AppError && error.statusCode === 404,
    );

    const archivedProjects = await listProjects(listProjectsQuerySchema.parse({
      status: "ARCHIVED",
      q: titlePrefix,
    }));
    assert.equal(archivedProjects.pagination.total, 1);
  } finally {
    if (projectId) {
      await prisma.project.delete({ where: { id: projectId } });
    }
    await prisma.$disconnect();
  }
});
