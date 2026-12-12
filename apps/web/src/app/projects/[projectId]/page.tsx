"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { ProjectSceneInput } from "@anithium/shared";
import {
  archiveProject,
  getProject,
  updateProject,
  type ProjectDetails,
} from "../../../lib/api/projects";

const visualTypes: Array<{ value: ProjectSceneInput["visualType"]; label: string }> = [
  { value: "KINETIC_TYPOGRAPHY", label: "Kinetic typography" },
  { value: "ANIMATED_INTERFACE", label: "Animated interface" },
  { value: "DIAGRAM", label: "Diagram" },
  { value: "OBJECT_ANIMATION", label: "Object animation" },
  { value: "IMAGE", label: "Image" },
  { value: "VIDEO", label: "Video footage" },
];

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function readable(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}

export default function ProjectDetailsPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sceneTitle, setSceneTitle] = useState("");
  const [sceneHeadline, setSceneHeadline] = useState("");
  const [sceneNarration, setSceneNarration] = useState("");
  const [sceneVisualType, setSceneVisualType] = useState<ProjectSceneInput["visualType"]>("KINETIC_TYPOGRAPHY");
  const [sceneDuration, setSceneDuration] = useState(5);
  const [sceneFormOpen, setSceneFormOpen] = useState(false);

  async function refreshProject(signal?: AbortSignal) {
    const data = await getProject(projectId, signal);
    setProject(data);
    setError(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    getProject(projectId, controller.signal)
      .then((data) => {
        setProject(data);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Unable to load this project.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [projectId]);

  async function handleStatusChange(nextStatus: "DRAFT" | "PLANNING" | "READY_FOR_REVIEW" | "APPROVED") {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateProject(projectId, { status: nextStatus });
      setProject((current) => current ? { ...current, ...updated } : updated);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update project status.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddScene(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;

    setSaving(true);
    setError(null);

    const existingScenes: ProjectSceneInput[] = project.scenes.map((scene) => ({
      title: scene.title,
      narration: scene.narration,
      visualType: scene.visualType,
      durationSeconds: scene.durationSeconds,
      ...(scene.headline ? { headline: scene.headline } : {}),
      ...(scene.body ? { body: scene.body } : {}),
      ...(scene.kicker ? { kicker: scene.kicker } : {}),
      ...(scene.visualBrief ? { visualBrief: scene.visualBrief } : {}),
      ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
    }));

    const nextScenes: ProjectSceneInput[] = [
      ...existingScenes,
      {
        title: sceneTitle,
        ...(sceneHeadline.trim() ? { headline: sceneHeadline.trim() } : {}),
        narration: sceneNarration,
        visualType: sceneVisualType,
        durationSeconds: sceneDuration,
      },
    ];

    try {
      await updateProject(projectId, { scenes: nextScenes });
      await refreshProject();
      setSceneTitle("");
      setSceneHeadline("");
      setSceneNarration("");
      setSceneVisualType("KINETIC_TYPOGRAPHY");
      setSceneDuration(5);
      setSceneFormOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to add this scene.");
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive() {
    if (!project || !window.confirm("Archive this project? It will leave the active project list, but its history will be retained.")) {
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await archiveProject(projectId);
      router.push("/projects");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to archive this project.");
      setSaving(false);
    }
  }

  if (loading) {
    return <main className="studio-page"><div className="empty-state"><span className="loading-mark" /> Loading project…</div></main>;
  }

  if (!project) {
    return (
      <main className="studio-page">
        <Link className="back-link" href="/projects">← Back to projects</Link>
        <div className="error-panel"><strong>Project unavailable</strong><span>{error ?? "This project could not be found."}</span></div>
      </main>
    );
  }

  return (
    <main className="studio-page">
      <header className="page-topbar detail-topbar">
        <div>
          <Link className="back-link" href="/projects">← All projects</Link>
          <p className="overline">PROJECT / {project.id.slice(-8).toUpperCase()}</p>
          <h1>{project.title}</h1>
          <p className="page-description">{project.description || "No project description has been added."}</p>
        </div>
        <div className="detail-actions">
          <label className="status-control">
            <span>PROJECT STATUS</span>
            <select
              value={project.status}
              disabled={saving || project.status === "ARCHIVED"}
              onChange={(event) => void handleStatusChange(event.target.value as "DRAFT" | "PLANNING" | "READY_FOR_REVIEW" | "APPROVED")}
            >
              <option value="DRAFT">Draft</option>
              <option value="PLANNING">Planning</option>
              <option value="READY_FOR_REVIEW">Ready for review</option>
              <option value="APPROVED">Approved</option>
            </select>
          </label>
          <button className="danger-button" type="button" disabled={saving || project.status === "ARCHIVED"} onClick={() => void handleArchive()}>
            Archive
          </button>
        </div>
      </header>

      {error && <div className="error-panel"><strong>Action could not be completed.</strong><span>{error}</span></div>}

      <section className="project-overview-grid">
        <div className="overview-stat"><span>ASPECT RATIO</span><strong>{project.aspectRatio}</strong></div>
        <div className="overview-stat"><span>FRAME RATE</span><strong>{project.fps} FPS</strong></div>
        <div className="overview-stat"><span>CANVAS</span><strong>{project.width} × {project.height}</strong></div>
        <div className="overview-stat"><span>LAST UPDATED</span><strong>{formatDate(project.updatedAt)}</strong></div>
      </section>

      <div className="detail-content-grid">
        <section className="scene-section">
          <div className="section-heading-row">
            <div><p className="overline">VIDEO STRUCTURE</p><h2>Scenes <span>{project.scenes.length.toString().padStart(2, "0")}</span></h2></div>
            <button className="primary-button" type="button" onClick={() => setSceneFormOpen((open) => !open)}>
              {sceneFormOpen ? "Close" : "+ Add scene"}
            </button>
          </div>

          {sceneFormOpen && (
            <form className="create-project-panel scene-form" onSubmit={handleAddScene}>
              <div className="panel-heading"><div><p className="overline">NEW SCENE</p><h2>Add a scene</h2></div></div>
              <div className="form-grid">
                <label className="field-label">
                  Scene name
                  <input required maxLength={120} value={sceneTitle} onChange={(event) => setSceneTitle(event.target.value)} placeholder="e.g. Opening hook" />
                </label>
                <label className="field-label">
                  Visual type
                  <select value={sceneVisualType} onChange={(event) => setSceneVisualType(event.target.value as ProjectSceneInput["visualType"])}>
                    {visualTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}
                  </select>
                </label>
                <label className="field-label full-field">
                  On-screen headline <span className="optional-label">OPTIONAL</span>
                  <input maxLength={160} value={sceneHeadline} onChange={(event) => setSceneHeadline(event.target.value)} placeholder="The main words shown on screen" />
                </label>
                <label className="field-label full-field">
                  Narration <span className="optional-label">OPTIONAL</span>
                  <textarea rows={3} maxLength={6000} value={sceneNarration} onChange={(event) => setSceneNarration(event.target.value)} placeholder="Voiceover for this scene" />
                </label>
                <label className="field-label">
                  Duration (seconds)
                  <input type="number" min={1} max={120} value={sceneDuration} onChange={(event) => setSceneDuration(Number(event.target.value))} />
                </label>
              </div>
              <div className="form-actions">
                <button className="secondary-button" type="button" onClick={() => setSceneFormOpen(false)}>Cancel</button>
                <button className="primary-button" type="submit" disabled={saving || !sceneTitle.trim()}>{saving ? "Saving…" : "Add scene"}</button>
              </div>
            </form>
          )}

          {project.scenes.length ? (
            <div className="scene-list">
              {project.scenes.map((scene) => (
                <article className="scene-card" key={scene.id}>
                  <div className="scene-order">{String(scene.position + 1).padStart(2, "0")}</div>
                  <div className="scene-main">
                    <div className="scene-heading"><h3>{scene.title}</h3><span>{scene.durationSeconds}s</span></div>
                    {scene.headline && <p className="scene-headline">{scene.headline}</p>}
                    {scene.narration && <p className="scene-narration">{scene.narration}</p>}
                    <div className="scene-tags"><span>{readable(scene.visualType)}</span><span>{scene.durationSeconds} seconds</span></div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state compact-empty">
              <div className="empty-glyph">01/</div>
              <h2>No scenes yet</h2>
              <p>Start shaping this project by adding its first scene.</p>
              <button className="secondary-button" type="button" onClick={() => setSceneFormOpen(true)}>+ Add first scene</button>
            </div>
          )}
        </section>

        <aside className="version-panel">
          <p className="overline">PROJECT HISTORY</p>
          <h2>Versions</h2>
          <p className="panel-description">Every saved project change creates a restorable snapshot record.</p>
          <div className="version-list">
            {project.versions.map((version, index) => (
              <div className="version-item" key={version.version}>
                <span className="version-marker">{index === 0 ? "●" : "○"}</span>
                <div><strong>Version {version.version}</strong><small>{formatDate(version.createdAt)}</small></div>
                {index === 0 && <span className="latest-label">LATEST</span>}
              </div>
            ))}
          </div>
          <div className="version-note">Snapshots are retained in the database. Restore and compare controls will be added with the version review module.</div>
        </aside>
      </div>
    </main>
  );
}
