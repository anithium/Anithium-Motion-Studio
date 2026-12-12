import assert from "node:assert/strict";
import test from "node:test";
import {
  createProjectInputSchema,
  listProjectsQuerySchema,
  updateProjectInputSchema,
} from "./project.js";

test("create project input trims title and applies defaults", () => {
  const input = createProjectInputSchema.parse({ title: "  Security reel  " });

  assert.equal(input.title, "Security reel");
  assert.equal(input.aspectRatio, "9:16");
  assert.deepEqual(input.scenes, []);
});

test("project list query coerces pagination values", () => {
  const query = listProjectsQuerySchema.parse({ page: "2", pageSize: "15" });

  assert.equal(query.page, 2);
  assert.equal(query.pageSize, 15);
});

test("project list query rejects excessive page sizes", () => {
  const result = listProjectsQuerySchema.safeParse({ pageSize: "1000" });

  assert.equal(result.success, false);
});

test("project update requires a change beyond the expected version token", () => {
  assert.equal(updateProjectInputSchema.safeParse({}).success, false);
  assert.equal(updateProjectInputSchema.safeParse({ expectedVersion: 1 }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({ expectedVersion: 1, title: "Updated" }).success, true);
});
