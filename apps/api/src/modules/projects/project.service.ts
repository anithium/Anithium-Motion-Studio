import type {
  CreateProjectInput,
  ListProjectsQuery,
  ProjectSceneInput,
  UpdateProjectInput,
} from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";

const projectListInclude = {
  _count: {
    select: { scenes: true, assets: true, renderJobs: true },
  },
};

const projectInclude = {
  scenes: {
    orderBy: { position: "asc" as const },
  },
  _count: {
    select: { scenes: true, assets: true, renderJobs: true },
  },
};

function sceneCreateData(scenes: ProjectSceneInput[]) {
  return scenes.map((scene, position) => ({
    position,
    title: scene.title,
    narration: scene.narration,
    visualType: scene.visualType,
    durationSeconds: scene.durationSeconds,
    ...(scene.headline === undefined ? {} : { headline: scene.headline }),
    ...(scene.body === undefined ? {} : { body: scene.body }),
    ...(scene.kicker === undefined ? {} : { kicker: scene.kicker }),
    ...(scene.visualBrief === undefined ? {} : { visualBrief: scene.visualBrief }),
    ...(scene.accentColor === undefined ? {} : { accentColor: scene.accentColor }),
  }));
}

function toSnapshot(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function listProjects(query: ListProjectsQuery) {
  const archivedOnly = query.status === "ARCHIVED";
  const where: Prisma.ProjectWhereInput = {
    archivedAt: archivedOnly ? { not: null } : null,
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.q === undefined
      ? {}
      : { title: { contains: query.q, mode: "insensitive" } }),
  };

  const skip = (query.page - 1) * query.pageSize;
  const [items, total] = await prisma.$transaction([
    prisma.project.findMany({
      where,
      include: projectListInclude,
      orderBy: { updatedAt: "desc" },
      skip,
      take: query.pageSize,
    }),
    prisma.project.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    },
  };
}

export async function getProject(projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: {
      ...projectInclude,
      versions: {
        select: { version: true, createdAt: true },
        orderBy: { version: "desc" },
        take: 10,
      },
    },
  });

  if (!project) {
    throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
  }

  return project;
}

export async function createProject(input: CreateProjectInput) {
  return prisma.$transaction(async (transaction) => {
    const project = await transaction.project.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        aspectRatio: input.aspectRatio,
        scenes: { create: sceneCreateData(input.scenes) },
      },
      include: projectInclude,
    });

    await transaction.projectVersion.create({
      data: {
        projectId: project.id,
        version: 1,
        snapshot: toSnapshot(project),
      },
    });

    return project;
  });
}

export async function updateProject(projectId: string, input: UpdateProjectInput) {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.project.findFirst({
      where: { id: projectId, archivedAt: null },
      select: { id: true },
    });

    if (!existing) {
      throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
    }

    const projectData: Prisma.ProjectUpdateInput = {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.aspectRatio === undefined ? {} : { aspectRatio: input.aspectRatio }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.scenes === undefined
        ? {}
        : { scenes: { deleteMany: {}, create: sceneCreateData(input.scenes) } }),
    };

    const updated = await transaction.project.update({
      where: { id: projectId },
      data: projectData,
      include: projectInclude,
    });

    const latestVersion = await transaction.projectVersion.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    await transaction.projectVersion.create({
      data: {
        projectId,
        version: (latestVersion?.version ?? 0) + 1,
        snapshot: toSnapshot(updated),
      },
    });

    return updated;
  });
}

export async function archiveProject(projectId: string) {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.project.findFirst({
      where: { id: projectId, archivedAt: null },
      select: { id: true },
    });

    if (!existing) {
      throw new AppError(404, "PROJECT_NOT_FOUND", "The requested project was not found.");
    }

    const archived = await transaction.project.update({
      where: { id: projectId },
      data: {
        status: "ARCHIVED",
        archivedAt: new Date(),
      },
      include: projectInclude,
    });

    const latestVersion = await transaction.projectVersion.findFirst({
      where: { projectId },
      orderBy: { version: "desc" },
      select: { version: true },
    });

    await transaction.projectVersion.create({
      data: {
        projectId,
        version: (latestVersion?.version ?? 0) + 1,
        snapshot: toSnapshot(archived),
      },
    });

    return archived;
  });
}
