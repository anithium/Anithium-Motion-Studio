"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { VISUAL_TEMPLATE_OPTIONS, type ProjectAspectRatio, type ProjectStatusValue, type VisualTemplateId } from "@anithium/shared";
import {
  createProject,
  listProjects,
  permanentlyDeleteProject,
  type ProjectListResult,
} from "../../lib/api/projects";

const PAGE_SIZE = 9;

const statusOptions: Array<{ value: ProjectStatusValue | "ALL"; label: string }> = [
  { value: "ALL", label: "All statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "PLANNING", label: "Planning" },
  { value: "READY_FOR_REVIEW", label: "Ready for review" },
  { value: "APPROVED", label: "Approved" },
  { value: "ARCHIVED", label: "Archived" },
];

const ratioOptions: Array<{ value: ProjectAspectRatio; label: string }> = [
  { value: "9:16", label: "Vertical · 9:16" },
  { value: "16:9", label: "Landscape · 16:9" },
  { value: "1:1", label: "Square · 1:1" },
];

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function statusLabel(status: ProjectStatusValue): string {
  return status.toLowerCase().replaceAll("_", " ");
}

export default function ProjectsPage() {
  const [result, setResult] = useState<ProjectListResult | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ProjectStatusValue | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [aspectRatio, setAspectRatio] = useState<ProjectAspectRatio>("9:16");
  const [visualTemplate, setVisualTemplate] = useState<VisualTemplateId>("NOIR_EDITORIAL");
  const [createError, setCreateError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ projectId: string; message: string } | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    listProjects({
      page,
      pageSize: PAGE_SIZE,
      ...(search.trim() ? { q: search.trim() } : {}),
      ...(status === "ALL" ? {} : { status }),
    }, controller.signal)
      .then((data) => {
        setResult(data);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Unable to load projects.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, search, status, reloadToken]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);

    try {
      await createProject({
        title,
        description: description.trim() || null,
        aspectRatio,
        visualTemplate,
        scenes: [],
      });
      setTitle("");
      setDescription("");
      setAspectRatio("9:16");
      setVisualTemplate("NOIR_EDITORIAL");
      setCreateOpen(false);
      setPage(1);
      setReloadToken((value) => value + 1);
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : "Unable to create project.");
    } finally {
      setCreating(false);
    }
  }

  async function handlePermanentDelete(projectId: string) {
    if (deletingProjectId) return;
    const previousTotal = result?.meta.total ?? 0;
    setDeletingProjectId(projectId);
    setDeleteError(null);
    setDeleteNotice(null);

    try {
      const deletion = await permanentlyDeleteProject(projectId);
      setPendingDeleteId(null);
      setResult((current) => current ? {
        ...current,
        data: current.data.filter((project) => project.id !== projectId),
        meta: {
          ...current.meta,
          total: Math.max(0, current.meta.total - 1),
          totalPages: Math.max(1, Math.ceil(Math.max(0, current.meta.total - 1) / PAGE_SIZE)),
        },
      } : current);

      if (deletion.cleanupFailures > 0) {
        setDeleteNotice("The project was deleted, but " + deletion.cleanupFailures + " stored file(s) could not be removed. Check the API logs.");
      }

      const nextTotalPages = Math.max(1, Math.ceil(Math.max(0, previousTotal - 1) / PAGE_SIZE));
      if (page > nextTotalPages) setPage(nextTotalPages);
      else setReloadToken((value) => value + 1);
    } catch (cause) {
      setDeleteError({
        projectId,
        message: cause instanceof Error ? cause.message : "Unable to permanently delete this project.",
      });
    } finally {
      setDeletingProjectId(null);
    }
  }

  return (
    <main className="studio-page">
      <header className="page-topbar">
        <div>
          <Link className="back-link" href="/">← Overview</Link>
          <p className="overline">WORKSPACE / LIBRARY</p>
          <h1>Projects</h1>
          <p className="page-description">Your video projects, scripts and scene plans in one place.</p>
        </div>
        <button className="primary-button" type="button" onClick={() => setCreateOpen((open) => !open)}>
          {createOpen ? "Close" : "+ New project"}
        </button>
      </header>

      {createOpen && (
        <form className="create-project-panel" onSubmit={handleCreate}>
          <div className="panel-heading">
            <div><p className="overline">NEW WORKSPACE</p><h2>Create a project</h2></div>
            <span className="panel-index">PROJECT / 001</span>
          </div>
          <div className="form-grid">
            <label className="field-label">
              Project title
              <input
                autoFocus
                required
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Indirect Prompt Injection"
              />
            </label>
            <label className="field-label">
              Aspect ratio
              <select value={aspectRatio} onChange={(event) => setAspectRatio(event.target.value as ProjectAspectRatio)}>
                {ratioOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="field-label">
              Visual template
              <select value={visualTemplate} onChange={(event) => setVisualTemplate(event.target.value as VisualTemplateId)}>
                {VISUAL_TEMPLATE_OPTIONS.map((template) => <option value={template.id} key={template.id}>{template.name} — {template.description}</option>)}
              </select>
            </label>
            <label className="field-label full-field">
              Description <span className="optional-label">OPTIONAL</span>
              <textarea
                rows={3}
                maxLength={4000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What is this video about?"
              />
            </label>
          </div>
          {createError && <p className="inline-error">{createError}</p>}
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button className="primary-button" type="submit" disabled={creating || !title.trim()}>
              {creating ? "Creating…" : "Create project"}
            </button>
          </div>
        </form>
      )}

      {deleteNotice && <div className="project-delete-notice" role="status">{deleteNotice}<button type="button" onClick={() => setDeleteNotice(null)} aria-label="Dismiss notice">×</button></div>}

      <section className="library-toolbar" aria-label="Project filters">
        <label className="search-field">
          <span aria-hidden="true">⌕</span>
          <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search projects…" />
        </label>
        <label className="filter-field">
          <span className="sr-only">Filter by status</span>
          <select value={status} onChange={(event) => { setStatus(event.target.value as ProjectStatusValue | "ALL"); setPage(1); }}>
            {statusOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select>
        </label>
        <div className="result-count">{result?.meta.total ?? "—"} PROJECTS</div>
      </section>

      {error && <div className="error-panel"><strong>Could not load projects.</strong><span>{error}</span><button type="button" onClick={() => setReloadToken((value) => value + 1)}>Retry</button></div>}

      {loading ? (
        <div className="empty-state"><span className="loading-mark" /> Loading project library…</div>
      ) : result?.data.length ? (
        <>
          <div className="project-grid">
            {result.data.map((project, index) => (
              <article className="project-card" key={project.id}>
                <div className="project-card-top">
                  <span className="project-number">AMS / {String((page - 1) * PAGE_SIZE + index + 1).padStart(3, "0")}</span>
                  <span className={`status-pill status-${project.status.toLowerCase()}`}>{statusLabel(project.status)}</span>
                </div>
                <h2><Link href={`/projects/${project.id}`}>{project.title}</Link></h2>
                <p className="project-card-description">{project.description || "No description added yet."}</p>
                <div className="project-card-meta">
                  <span>{project._count.scenes} SCENES</span>
                  <span>{project.aspectRatio}</span>
                  <span>UPDATED {formatDate(project.updatedAt)}</span>
                </div>
                {pendingDeleteId === project.id ? (
                  <div className="project-delete-confirm" role="group" aria-label={`Confirm deletion of ${project.title}`}>
                    <p>Delete this project permanently? All scenes, versions, uploaded media, voiceovers and render files will be removed. This cannot be undone.</p>
                    {deleteError?.projectId === project.id && <p className="project-delete-error" role="alert">{deleteError.message}</p>}
                    <div>
                      <button className="danger-button" type="button" disabled={deletingProjectId === project.id}
                        onClick={() => void handlePermanentDelete(project.id)}>
                        {deletingProjectId === project.id ? "Deleting…" : "Delete permanently"}
                      </button>
                      <button className="secondary-button" type="button" disabled={deletingProjectId === project.id}
                        onClick={() => { setPendingDeleteId(null); setDeleteError(null); }}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="project-card-actions">
                    <Link className="project-open-link" href={`/projects/${project.id}`}>Open project <span>↗</span></Link>
                    <button className="danger-text-action project-delete-trigger" type="button"
                      onClick={() => { setPendingDeleteId(project.id); setDeleteError(null); }}>
                      Delete
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          <div className="pagination-row">
            <span>PAGE {result.meta.page} OF {Math.max(1, result.meta.totalPages)}</span>
            <div>
              <button className="secondary-button" type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
              <button className="secondary-button" type="button" disabled={page >= result.meta.totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
            </div>
          </div>
        </>
      ) : (
        <div className="empty-state">
          <div className="empty-glyph">A/</div>
          <h2>No projects found</h2>
          <p>{search || status !== "ALL" ? "Try changing your search or status filter." : "Create your first video project to start planning scenes."}</p>
          {!search && status === "ALL" && <button className="primary-button" type="button" onClick={() => setCreateOpen(true)}>+ Create your first project</button>}
        </div>
      )}
    </main>
  );
}
