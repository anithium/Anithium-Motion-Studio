"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { projectVoiceoverAlignmentSchema, VISUAL_TEMPLATE_OPTIONS, type ProjectAudioLayerInput, type ProjectSceneInput, type ProjectStatusValue, type ProjectVisualLayerInput, type VisualTemplateId } from "@anithium/shared";
import {
  archiveProject,
  getProject,
  updateProject,
  type ProjectDetails,
  type ProjectScene,
} from "../../../lib/api/projects";
import {
  createProjectRenderJob,
  getRenderDownloadUrl,
  getRenderPreviewUrl,
  listProjectRenderJobs,
  type RenderJobSummary,
} from "../../../lib/api/render-jobs";
import {
  autoAcquireProjectAssets,
  autoGenerateProjectAudio,
  autoGenerateProjectVisualLayers,
  deleteProjectAsset,
  formatAssetSize,
  getAssetContentUrl,
  getAssetDownloadUrl,
  listProjectAssets,
  uploadProjectAsset,
  type AssetSourceMetadata,
  type ProjectAsset,
} from "../../../lib/api/assets";
import { SceneTimeline } from "./scene-timeline";
import { StoryboardGenerator } from "./storyboard-generator";
import { SceneVoiceoverGenerator } from "./voiceover-generator";
import { ProjectVoiceoverGenerator } from "./project-voiceover-generator";
import { MotionAssetLibrary, type MotionAssetPresetId } from "./motion-asset-library";
import { generateProjectVoiceover } from "../../../lib/api/speech";

type SceneTransition = "CUT" | "WIPE" | "ZOOM" | "GLITCH" | "LIGHT_SWEEP";
type TitleMotion = "WORD_STAGGER" | "TYPE_ON" | "POP_BURST" | "ROTATE_IN" | "FLIP_UP" | "SLIDE_UP";
type MaskReveal = "NONE" | "CIRCLE" | "DIAGONAL" | "SPLIT" | "STRIPES";
type ParticleMode = "NONE" | "DUST" | "DIGITAL" | "SPARKS";

const visualTypes: Array<{ value: ProjectSceneInput["visualType"]; label: string }> = [
  { value: "KINETIC_TYPOGRAPHY", label: "Kinetic typography" },
  { value: "ANIMATED_INTERFACE", label: "Animated interface" },
  { value: "DIAGRAM", label: "Diagram" },
  { value: "OBJECT_ANIMATION", label: "Object animation" },
  { value: "IMAGE", label: "Image" },
  { value: "VIDEO", label: "Video footage" },
];

const editableStatuses: ProjectStatusValue[] = [
  "DRAFT",
  "PLANNING",
  "READY_FOR_REVIEW",
  "APPROVED",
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

function getAssetSourceDetails(asset: ProjectAsset): { license: string; sourceUrl?: string; attribution?: string; licenseUrl?: string; provider?: string; model?: string } | null {
  const metadata = asset.metadata;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const source = (metadata as Record<string, unknown>).source;
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const values = source as Record<string, unknown>;
  const license = typeof values.license === "string" ? values.license : "UNVERIFIED";
  return {
    license,
    ...(typeof values.sourceUrl === "string" ? { sourceUrl: values.sourceUrl } : {}),
    ...(typeof values.attribution === "string" ? { attribution: values.attribution } : {}),
    ...(typeof values.licenseUrl === "string" ? { licenseUrl: values.licenseUrl } : {}),
    ...(typeof values.provider === "string" ? { provider: values.provider } : {}),
    ...(typeof values.model === "string" ? { model: values.model } : {}),
  };
}

function readableAssetLicense(value: string): string {
  const labels: Record<string, string> = {
    UNVERIFIED: "Licence not verified",
    ORIGINAL: "Original / owned",
    AI_GENERATED: "AI-generated visual",
    PDM: "Public Domain Mark",
    CC0: "CC0",
    CC_BY: "CC BY",
    CC_BY_SA: "CC BY-SA",
    OPENVERSE: "Openverse (see source licence)",
    PEXELS: "Pexels licence",
    PIXABAY: "Pixabay Content License",
    MIXKIT: "Mixkit Free License",
    OTHER_PERMISSION: "Other permission",
  };
  return labels[value] ?? "Licence not verified";
}

function toSceneInput(scene: ProjectScene): ProjectSceneInput {
  return {
    title: scene.title,
    narration: scene.narration,
    visualType: scene.visualType,
    durationSeconds: scene.durationSeconds,
    visualLayers: scene.visualLayers ?? [],
    assetIds: scene.assets
      .filter((assignment) => assignment.asset.type === "IMAGE" || assignment.asset.type === "VIDEO" || assignment.asset.type === "AUDIO")
      .map((assignment) => assignment.assetId),
    ...(scene.headline ? { headline: scene.headline } : {}),
    ...(scene.body ? { body: scene.body } : {}),
    ...(scene.kicker ? { kicker: scene.kicker } : {}),
    ...(scene.visualBrief ? { visualBrief: scene.visualBrief } : {}),
    ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
  };
}

export default function ProjectDetailsPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const projectId = params.projectId;

  const [project, setProject] = useState<ProjectDetails | null>(null);
  const [renderJobs, setRenderJobs] = useState<RenderJobSummary[]>([]);
  const [renderQueueError, setRenderQueueError] = useState<string | null>(null);
  const [queueingRender, setQueueingRender] = useState(false);
  const [assets, setAssets] = useState<ProjectAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [assetDiscoveryMessage, setAssetDiscoveryMessage] = useState<string | null>(null);
  const [discoveringAssets, setDiscoveringAssets] = useState(false);
  const [generatingProjectAudio, setGeneratingProjectAudio] = useState(false);
  const [assetLicense, setAssetLicense] = useState<AssetSourceMetadata["license"]>("UNVERIFIED");
  const [assetSourceUrl, setAssetSourceUrl] = useState("");
  const [assetAttribution, setAssetAttribution] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [projectTitle, setProjectTitle] = useState("");
  const [projectDescription, setProjectDescription] = useState("");

  const [sceneFormOpen, setSceneFormOpen] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [sceneTitle, setSceneTitle] = useState("");
  const [sceneHeadline, setSceneHeadline] = useState("");
  const [sceneBody, setSceneBody] = useState("");
  const [sceneKicker, setSceneKicker] = useState("");
  const [sceneNarration, setSceneNarration] = useState("");
  const [sceneVisualBrief, setSceneVisualBrief] = useState("");
  const [sceneVisualType, setSceneVisualType] = useState<ProjectSceneInput["visualType"]>("KINETIC_TYPOGRAPHY");
  const [sceneDuration, setSceneDuration] = useState(5);
  const [sceneAccentColor, setSceneAccentColor] = useState("#75C6B5");
  const [sceneTransition, setSceneTransition] = useState<SceneTransition>("CUT");
  const [scenePresenterEnabled, setScenePresenterEnabled] = useState(false);
  const [sceneMaskReveal, setSceneMaskReveal] = useState<MaskReveal>("NONE");
  const [particleMode, setParticleMode] = useState<ParticleMode>("NONE");
  const [titleMotion, setTitleMotion] = useState<TitleMotion>("WORD_STAGGER");
  const [selectedMotionAssetId, setSelectedMotionAssetId] = useState<MotionAssetPresetId | "">("");
  const [assetSearch, setAssetSearch] = useState("");
  const [assetTypeFilter, setAssetTypeFilter] = useState<"ALL" | ProjectAsset["type"]>("ALL");
  const [selectedImageAssetId, setSelectedImageAssetId] = useState("");
  const [selectedVideoAssetId, setSelectedVideoAssetId] = useState("");
  const [selectedAudioAssetId, setSelectedAudioAssetId] = useState("");
  const [sceneVisualLayers, setSceneVisualLayers] = useState<ProjectVisualLayerInput[]>([]);
  const [generatingVisualLayers, setGeneratingVisualLayers] = useState(false);
  const [visualLayerGenerationMessage, setVisualLayerGenerationMessage] = useState<string | null>(null);
  const [backgroundMusicAssetId, setBackgroundMusicAssetId] = useState("");
  const [backgroundMusicVolume, setBackgroundMusicVolume] = useState(0.16);
  const [backgroundMusicFadeInSeconds, setBackgroundMusicFadeInSeconds] = useState(1.5);
  const [backgroundMusicFadeOutSeconds, setBackgroundMusicFadeOutSeconds] = useState(2);
  const [audioLayers, setAudioLayers] = useState<ProjectAudioLayerInput[]>([]);
  const [savingAudioSettings, setSavingAudioSettings] = useState(false);
  const [audioSettingsError, setAudioSettingsError] = useState<string | null>(null);
  const [audioAutomationMessage, setAudioAutomationMessage] = useState<string | null>(null);

  const hasActiveRender = renderJobs.some((job) => job.status === "QUEUED" || job.status === "RENDERING");
  const projectVoiceoverAsset = assets.find((asset) =>
    asset.type === "AUDIO" && asset.originalName.startsWith("project-voiceover-"),
  ) ?? null;
  const voiceoverAlignmentResult = projectVoiceoverAlignmentSchema.safeParse(projectVoiceoverAsset?.metadata?.alignment);
  const projectVoiceoverAlignment = voiceoverAlignmentResult.success ? voiceoverAlignmentResult.data : null;
  const sceneAudioAssetIds = new Set((project?.scenes ?? []).flatMap((scene) =>
    scene.assets.filter((assignment) => assignment.asset.type === "AUDIO").map((assignment) => assignment.assetId),
  ));
  const backgroundMusicAssets = assets.filter((asset) =>
    asset.type === "AUDIO" &&
    !asset.originalName.startsWith("project-voiceover-") &&
    !sceneAudioAssetIds.has(asset.id),
  );
  const backgroundMusicAsset = backgroundMusicAssets.find((asset) => asset.id === backgroundMusicAssetId) ?? null;
  const reservedAudioAssetIds = new Set([...sceneAudioAssetIds, ...(backgroundMusicAssetId ? [backgroundMusicAssetId] : [])]);
  const soundEffectAssets = assets.filter((asset) =>
    asset.type === "AUDIO" &&
    !asset.originalName.startsWith("project-voiceover-") &&
    !reservedAudioAssetIds.has(asset.id),
  );
  const availableSoundEffectAssets = soundEffectAssets;
  const audioLayerPreviews = useMemo(() => audioLayers.flatMap((layer) => {
    const asset = assets.find((candidate) => candidate.id === layer.assetId);
    return asset ? [{ ...layer, url: getAssetContentUrl(asset.id) }] : [];
  }), [audioLayers, assets]);
  const filteredAssets = useMemo(() => {
    const query = assetSearch.trim().toLowerCase();
    return assets.filter((asset) => {
      const matchesType = assetTypeFilter === "ALL" || asset.type === assetTypeFilter;
      const matchesQuery = !query || [asset.originalName, asset.mimeType, asset.type].join(" ").toLowerCase().includes(query);
      return matchesType && matchesQuery;
    });
  }, [assets, assetSearch, assetTypeFilter]);

  useEffect(() => {
    let cancelled = false;
    setAssetsLoading(true);

    listProjectAssets(projectId)
      .then((items) => {
        if (!cancelled) {
          setAssets(items);
          setAssetError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) setAssetError(cause instanceof Error ? cause.message : "Unable to load media assets.");
      })
      .finally(() => {
        if (!cancelled) setAssetsLoading(false);
      });

    return () => { cancelled = true; };
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;

    const loadRenderJobs = async () => {
      try {
        const jobs = await listProjectRenderJobs(projectId);
        if (!cancelled) {
          setRenderJobs(jobs);
          setRenderQueueError(null);
        }
      } catch (cause) {
        if (!cancelled) {
          setRenderQueueError(cause instanceof Error ? cause.message : "Unable to load render jobs.");
        }
      }
    };

    void loadRenderJobs();
    const interval = hasActiveRender ? setInterval(() => void loadRenderJobs(), 1500) : null;

    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
    };
  }, [projectId, hasActiveRender]);

  function syncProjectAudioSettings(data: ProjectDetails) {
    setBackgroundMusicAssetId(data.backgroundMusicAssetId ?? "");
    setBackgroundMusicVolume(data.backgroundMusicVolume ?? 0.16);
    setBackgroundMusicFadeInSeconds(data.backgroundMusicFadeInSeconds ?? 1.5);
    setBackgroundMusicFadeOutSeconds(data.backgroundMusicFadeOutSeconds ?? 2);
    setAudioLayers(data.audioLayers ?? []);
  }

  async function refreshProject(signal?: AbortSignal) {
    const data = await getProject(projectId, signal);
    setProject(data);
    setProjectTitle(data.title);
    setProjectDescription(data.description ?? "");
    syncProjectAudioSettings(data);
    setError(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    getProject(projectId, controller.signal)
      .then((data) => {
        setProject(data);
        setProjectTitle(data.title);
        setProjectDescription(data.description ?? "");
        syncProjectAudioSettings(data);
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

  function resetSceneForm() {
    setEditingSceneId(null);
    setSceneTitle("");
    setSceneHeadline("");
    setSceneBody("");
    setSceneKicker("");
    setSceneNarration("");
    setSceneVisualBrief("");
    setSceneVisualType("KINETIC_TYPOGRAPHY");
    setSceneDuration(5);
    setSceneAccentColor("#75C6B5");
    setSceneTransition("CUT");
    setScenePresenterEnabled(false);
    setSceneMaskReveal("NONE");
    setParticleMode("NONE");
    setTitleMotion("WORD_STAGGER");
    setSelectedMotionAssetId("");
    setSelectedImageAssetId("");
    setSelectedVideoAssetId("");
    setSelectedAudioAssetId("");
    setSceneVisualLayers([]);
    setVisualLayerGenerationMessage(null);
  }

  function openNewSceneForm() {
    resetSceneForm();
    setSceneFormOpen(true);
  }

  function openEditSceneForm(scene: ProjectScene) {
    setEditingSceneId(scene.id);
    setSceneTitle(scene.title);
    setSceneHeadline(scene.headline ?? "");
    setSceneBody(scene.body ?? "");
    setSceneKicker(scene.kicker ?? "");
    setSceneNarration(scene.narration);
    setSceneVisualLayers(scene.visualLayers ?? []);
    setVisualLayerGenerationMessage(null);
    setSceneVisualBrief((scene.visualBrief ?? "")
      .replace(/ASSET_PRESET:\s*[a-z-]+/ig, "")
      .replace(/SCENE_TRANSITION:\s*(CUT|WIPE|ZOOM|GLITCH|LIGHT_SWEEP)/ig, "")
      .replace(/TITLE_MOTION:\s*(WORD_STAGGER|TYPE_ON|POP_BURST|ROTATE_IN|FLIP_UP|SLIDE_UP)/ig, "")
      .replace(/PRESENTER_MODE:\s*ANIME_HOST/ig, "")
      .replace(/MASK_REVEAL:\s*(CIRCLE|DIAGONAL|SPLIT|STRIPES)/ig, "")
      .replace(/PARTICLE_MODE:\s*(DUST|DIGITAL|SPARKS)/ig, "")
      .trim());
    setScenePresenterEnabled(/PRESENTER_MODE:\s*ANIME_HOST/i.test(scene.visualBrief ?? ""));
    const maskMatch = /MASK_REVEAL:\s*(CIRCLE|DIAGONAL|SPLIT|STRIPES)/i.exec(scene.visualBrief ?? "");
    setSceneMaskReveal((maskMatch?.[1]?.toUpperCase() as MaskReveal | undefined) ?? "NONE");
    const particleMatch = /PARTICLE_MODE:\s*(DUST|DIGITAL|SPARKS)/i.exec(scene.visualBrief ?? "");
    setParticleMode((particleMatch?.[1]?.toUpperCase() as ParticleMode | undefined) ?? "NONE");
    setSceneVisualType(scene.visualType);
    setSceneDuration(scene.durationSeconds);
    setSceneAccentColor(scene.accentColor ?? "#75C6B5");
    const transitionMatch = /SCENE_TRANSITION:\s*(CUT|WIPE|ZOOM|GLITCH|LIGHT_SWEEP)/i.exec(scene.visualBrief ?? "");
    setSceneTransition((transitionMatch?.[1]?.toUpperCase() as SceneTransition | undefined) ?? "CUT");
    const titleMotionMatch = /TITLE_MOTION:\s*(WORD_STAGGER|TYPE_ON|POP_BURST|ROTATE_IN|FLIP_UP|SLIDE_UP)/i.exec(scene.visualBrief ?? "");
    setTitleMotion((titleMotionMatch?.[1]?.toUpperCase() as TitleMotion | undefined) ?? "WORD_STAGGER");
    const motionAssetMatch = /ASSET_PRESET:\s*([a-z-]+)/i.exec(scene.visualBrief ?? "");
    setSelectedMotionAssetId((motionAssetMatch?.[1] as MotionAssetPresetId | undefined) ?? "");
    const visualLayerAssetIds = new Set((scene.visualLayers ?? []).map((layer) => layer.assetId));
    setSelectedImageAssetId(
      scene.assets.find((assignment) => assignment.asset.type === "IMAGE" && !visualLayerAssetIds.has(assignment.assetId))?.assetId ?? "",
    );
    setSelectedVideoAssetId(
      scene.assets.find((assignment) => assignment.asset.type === "VIDEO")?.assetId ?? "",
    );
    setSelectedAudioAssetId(
      scene.assets.find((assignment) => assignment.asset.type === "AUDIO")?.assetId ?? "",
    );
    setSceneFormOpen(true);
  }

  async function handleGenerateVisualLayers() {
    if (generatingVisualLayers || project?.status === "ARCHIVED") return;
    setGeneratingVisualLayers(true);
    setAssetError(null);
    setVisualLayerGenerationMessage(null);
    try {
      const result = await autoGenerateProjectVisualLayers(projectId);
      const [latestAssets] = await Promise.all([listProjectAssets(projectId), refreshProject()]);
      setAssets(latestAssets);
      const currentSceneLayers = result.added
        .filter((item) => item.sceneId === editingSceneId)
        .map((item) => item.layer);
      if (currentSceneLayers.length > 0) {
        setSceneVisualLayers((current) => [...current, ...currentSceneLayers].slice(0, 5));
      }
      const skippedCount = result.skipped.length;
      setVisualLayerGenerationMessage(
        result.message + (skippedCount > 0 ? " " + skippedCount + " scene(s) were skipped because a sticker was unnecessary, already present or unavailable." : ""),
      );
    } catch (cause) {
      setAssetError(cause instanceof Error ? cause.message : "Unable to generate transparent foreground visuals.");
    } finally {
      setGeneratingVisualLayers(false);
    }
  }

  function addSceneVisualLayer() {
    if (sceneVisualLayers.length >= 5) return;
    const usedAssetIds = new Set(sceneVisualLayers.map((layer) => layer.assetId));
    const nextAsset = assets.find((asset) =>
      asset.type === "IMAGE" &&
      asset.id !== selectedImageAssetId &&
      !usedAssetIds.has(asset.id),
    );
    if (!nextAsset) {
      setAssetError("No unused image asset is available. Use Auto-create visuals or add an image to the media library first.");
      return;
    }
    setAssetError(null);
    setSceneVisualLayers((current) => [...current, {
      id: crypto.randomUUID(),
      assetId: nextAsset.id,
      role: "STICKER",
      x: 0.69,
      y: 0.32,
      width: 0.22,
      height: 0.22,
      rotation: 0,
      opacity: 1,
      startSeconds: 0,
      durationSeconds: sceneDuration,
      entrance: "POP",
      loop: "FLOAT",
      exit: "FADE",
    }]);
  }

  function updateSceneVisualLayer(id: string, patch: Partial<ProjectVisualLayerInput>) {
    setSceneVisualLayers((current) => current.map((layer) => {
      if (layer.id !== id) return layer;
      const next = { ...layer, ...patch };
      next.x = Math.max(0, Math.min(1 - next.width, next.x));
      next.y = Math.max(0, Math.min(1 - next.height, next.y));
      next.width = Math.max(0.05, Math.min(1 - next.x, next.width));
      next.height = Math.max(0.05, Math.min(1 - next.y, next.height));
      next.startSeconds = Math.max(0, Math.min(Math.max(0, sceneDuration - 0.1), next.startSeconds));
      next.durationSeconds = Math.max(0.1, Math.min(sceneDuration - next.startSeconds, next.durationSeconds));
      return next;
    }));
  }

  function removeSceneVisualLayer(id: string) {
    setSceneVisualLayers((current) => current.filter((layer) => layer.id !== id));
  }

  async function handleVisualTemplateChange(nextTemplate: VisualTemplateId) {
    if (!project || savingTemplate || nextTemplate === project.visualTemplate || project.status === "ARCHIVED") return;
    setSavingTemplate(true);
    setTemplateError(null);
    setTemplateNotice(null);
    try {
      await updateProject(projectId, {
        expectedVersion: project.versions[0]?.version ?? 1,
        visualTemplate: nextTemplate,
      });
      await refreshProject();
      const selected = VISUAL_TEMPLATE_OPTIONS.find((item) => item.id === nextTemplate);
      setTemplateNotice((selected?.name ?? "Visual template") + " is now active. New previews and MP4 renders will use this art direction.");
    } catch (cause) {
      setTemplateError(cause instanceof Error ? cause.message : "Unable to change the visual template.");
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleProjectMetadataSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      await updateProject(projectId, {
        expectedVersion: project?.versions[0]?.version ?? 1,
        title: projectTitle,
        description: projectDescription.trim() || null,
      });
      await refreshProject();
      setProjectFormOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update project details.");
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(nextStatus: ProjectStatusValue) {
    setSaving(true);
    setError(null);

    try {
      await updateProject(projectId, {
        expectedVersion: project?.versions[0]?.version ?? 1,
        status: nextStatus as Exclude<ProjectStatusValue, "ARCHIVED">,
      });
      await refreshProject();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update project status.");
    } finally {
      setSaving(false);
    }
  }

  async function saveScenes(nextScenes: ProjectSceneInput[]) {
    const currentNarration = (project?.scenes ?? [])
      .map((scene) => scene.narration.trim())
      .filter(Boolean)
      .join("\n\n");
    const nextNarration = nextScenes
      .map((scene) => scene.narration.trim())
      .filter(Boolean)
      .join("\n\n");
    const narrationChanged = currentNarration !== nextNarration;

    setSaving(true);
    setError(null);

    try {
      await updateProject(projectId, {
        expectedVersion: project?.versions[0]?.version ?? 1,
        scenes: nextScenes,
      });
      await refreshProject();
      if (narrationChanged) {
        setAssets((current) => current.filter((asset) => !asset.originalName.startsWith("project-voiceover-")));
      }
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save scene changes.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSceneSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;

    const sceneInput: ProjectSceneInput = {
      title: sceneTitle.trim(),
      headline: sceneHeadline.trim(),
      body: sceneBody.trim(),
      kicker: sceneKicker.trim(),
      narration: sceneNarration,
      visualBrief: [
        sceneVisualBrief
          .replace(/ASSET_PRESET:\s*[a-z-]+/ig, "")
          .replace(/SCENE_TRANSITION:\s*(CUT|WIPE|ZOOM|GLITCH|LIGHT_SWEEP)/ig, "")
          .replace(/TITLE_MOTION:\s*(WORD_STAGGER|TYPE_ON|POP_BURST|ROTATE_IN|FLIP_UP|SLIDE_UP)/ig, "")
          .replace(/PRESENTER_MODE:\s*ANIME_HOST/ig, "")
          .replace(/MASK_REVEAL:\s*(CIRCLE|DIAGONAL|SPLIT|STRIPES)/ig, "")
          .replace(/PARTICLE_MODE:\s*(DUST|DIGITAL|SPARKS)/ig, "")
          .trim(),
        selectedMotionAssetId ? "ASSET_PRESET: " + selectedMotionAssetId : "",
        sceneTransition !== "CUT" ? "SCENE_TRANSITION: " + sceneTransition : "",
        titleMotion !== "WORD_STAGGER" ? "TITLE_MOTION: " + titleMotion : "",
        scenePresenterEnabled ? "PRESENTER_MODE: ANIME_HOST" : "",
        sceneMaskReveal !== "NONE" ? "MASK_REVEAL: " + sceneMaskReveal : "",
        particleMode !== "NONE" ? "PARTICLE_MODE: " + particleMode : "",
      ].filter(Boolean).join("\n\n").slice(0, 3000),
      visualType: sceneVisualType,
      durationSeconds: sceneDuration,
      accentColor: sceneAccentColor,
      visualLayers: sceneVisualLayers.map((layer) => ({
        ...layer,
        startSeconds: Math.min(layer.startSeconds, Math.max(0, sceneDuration - 0.1)),
        durationSeconds: Math.max(0.1, Math.min(layer.durationSeconds, sceneDuration - layer.startSeconds)),
      })),
      assetIds: [...new Set([
        ...(selectedVideoAssetId
          ? [selectedVideoAssetId]
          : selectedImageAssetId
            ? [selectedImageAssetId]
            : []),
        ...sceneVisualLayers.map((layer) => layer.assetId),
        ...(selectedAudioAssetId ? [selectedAudioAssetId] : []),
      ])],
    };

    const currentScenes = project.scenes.map(toSceneInput);
    const editingIndex = project.scenes.findIndex((scene) => scene.id === editingSceneId);

    if (editingIndex >= 0) {
      currentScenes[editingIndex] = sceneInput;
    } else {
      currentScenes.push(sceneInput);
    }

    const saved = await saveScenes(currentScenes);
    if (saved) {
      setSceneFormOpen(false);
      resetSceneForm();
    }
  }

  async function handleDeleteScene(sceneId: string) {
    if (!project) return;
    const scene = project.scenes.find((item) => item.id === sceneId);
    if (!scene || !window.confirm(`Delete “${scene.title}”? A new project version will be saved.`)) return;

    const nextScenes = project.scenes
      .filter((item) => item.id !== sceneId)
      .map(toSceneInput);

    await saveScenes(nextScenes);
    if (editingSceneId === sceneId) {
      setSceneFormOpen(false);
      resetSceneForm();
    }
  }

  async function handleTimelineReorder(sceneIds: string[]) {
    if (!project || saving || sceneIds.length !== project.scenes.length || new Set(sceneIds).size !== sceneIds.length) {
      return false;
    }

    const scenesById = new Map(project.scenes.map((scene) => [scene.id, scene]));
    const orderedScenes = sceneIds.map((sceneId) => scenesById.get(sceneId));
    if (orderedScenes.some((scene) => scene === undefined)) return false;

    return saveScenes(orderedScenes.map((scene) => toSceneInput(scene as ProjectScene)));
  }

  async function moveScene(sceneId: string, direction: -1 | 1) {
    if (!project) return;

    const currentIndex = project.scenes.findIndex((scene) => scene.id === sceneId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= project.scenes.length) return;

    const ordered = [...project.scenes];
    const [moved] = ordered.splice(currentIndex, 1);
    if (!moved) return;
    ordered.splice(targetIndex, 0, moved);

    await saveScenes(ordered.map(toSceneInput));
  }

  async function handleAssetUpload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setUploadingAsset(true);
    setAssetError(null);
    try {
      const asset = await uploadProjectAsset(projectId, file, {
        license: assetLicense,
        ...(assetSourceUrl.trim() ? { sourceUrl: assetSourceUrl.trim() } : {}),
        ...(assetAttribution.trim() ? { attribution: assetAttribution.trim() } : {}),
      });
      setAssets((current) => [asset, ...current]);
      setAssetLicense("UNVERIFIED");
      setAssetSourceUrl("");
      setAssetAttribution("");
      input.value = "";
    } catch (cause) {
      setAssetError(cause instanceof Error ? cause.message : "Unable to upload this file.");
    } finally {
      setUploadingAsset(false);
    }
  }

  async function handleAutoAssetDiscovery() {
    if (discoveringAssets || project?.status === "ARCHIVED") return;
    setDiscoveringAssets(true);
    setAssetError(null);
    setAssetDiscoveryMessage(null);
    try {
      const result = await autoAcquireProjectAssets(projectId);
      const [latestAssets] = await Promise.all([listProjectAssets(projectId), refreshProject()]);
      setAssets(latestAssets);
      const skippedCount = result.skipped.length;
      setAssetDiscoveryMessage(
        result.message + (skippedCount > 0 ? " " + skippedCount + " scene(s) were left unchanged or did not need stock imagery." : ""),
      );
    } catch (cause) {
      setAssetError(cause instanceof Error ? cause.message : "Automatic asset discovery failed.");
    } finally {
      setDiscoveringAssets(false);
    }
  }

  async function handleAutoAudioGeneration() {
    if (generatingProjectAudio || project?.status === "ARCHIVED" || !project?.scenes.length) return;
    setGeneratingProjectAudio(true);
    setAudioSettingsError(null);
    setAudioAutomationMessage(null);
    try {
      const result = await autoGenerateProjectAudio(projectId);
      const [latestAssets] = await Promise.all([listProjectAssets(projectId), refreshProject()]);
      setAssets(latestAssets);
      setAudioAutomationMessage(result.message);
    } catch (cause) {
      setAudioSettingsError(cause instanceof Error ? cause.message : "Automatic audio generation failed.");
    } finally {
      setGeneratingProjectAudio(false);
    }
  }

  function addAudioLayer(assetId: string) {
    const asset = soundEffectAssets.find((candidate) => candidate.id === assetId);
    if (!asset || audioLayers.length >= 12) return;
    const durationSeconds = Math.min(30, Math.max(0.5, asset.durationSeconds ?? 3));
    setAudioLayers((current) => [...current, {
      id: crypto.randomUUID(),
      assetId: asset.id,
      kind: "SFX",
      startSeconds: 0,
      durationSeconds,
      volume: 0.8,
      fadeInSeconds: 0,
      fadeOutSeconds: Math.min(0.2, durationSeconds),
    }]);
  }

  function updateAudioLayer(id: string, patch: Partial<ProjectAudioLayerInput>) {
    setAudioLayers((current) => current.map((layer) => {
      if (layer.id !== id) return layer;
      const next = { ...layer, ...patch };
      const availableFade = Math.max(0, next.durationSeconds);
      next.fadeInSeconds = Math.min(next.fadeInSeconds, availableFade);
      next.fadeOutSeconds = Math.min(next.fadeOutSeconds, Math.max(0, availableFade - next.fadeInSeconds));
      next.startSeconds = Math.min(next.startSeconds, Math.max(0, 180 - next.durationSeconds));
      return next;
    }));
  }

  async function handleBackgroundMusicSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingAudioSettings(true);
    setAudioSettingsError(null);
    try {
      await updateProject(projectId, {
        expectedVersion: project?.versions[0]?.version ?? 1,
        backgroundMusicAssetId: backgroundMusicAssetId || null,
        backgroundMusicVolume,
        backgroundMusicFadeInSeconds,
        backgroundMusicFadeOutSeconds,
        audioLayers,
      });
      await refreshProject();
    } catch (cause) {
      setAudioSettingsError(cause instanceof Error ? cause.message : "Unable to save audio settings.");
    } finally {
      setSavingAudioSettings(false);
    }
  }

  async function handleAssetDelete(asset: ProjectAsset) {
    if (!window.confirm(`Delete \“${asset.originalName}\” from this project?`)) return;
    setAssetError(null);
    try {
      await deleteProjectAsset(asset.id);
      setAssets((current) => current.filter((item) => item.id !== asset.id));
    } catch (cause) {
      setAssetError(cause instanceof Error ? cause.message : "Unable to delete this asset.");
    }
  }

  async function handleAutoProduce(nextScenes: ProjectSceneInput[]): Promise<boolean> {
    const currentNarration = (project?.scenes ?? [])
      .map((scene) => scene.narration.trim())
      .filter(Boolean)
      .join("\n\n");
    const nextNarration = nextScenes
      .map((scene) => scene.narration.trim())
      .filter(Boolean)
      .join("\n\n");
    const narrationChanged = currentNarration !== nextNarration;
    const reusableVoiceover = narrationChanged
      ? undefined
      : assets.find((asset) => asset.type === "AUDIO" && asset.originalName.startsWith("project-voiceover-"));

    const saved = await saveScenes(nextScenes);
    if (!saved) return false;

    setQueueingRender(true);
    setRenderQueueError(null);
    setAssetDiscoveryMessage(null);
    setVisualLayerGenerationMessage(null);
    try {
      const automationNotes: string[] = [];

      // Automatically fill missing scene backgrounds. Existing manual image/video
      // assignments are preserved by the asset-discovery service.
      try {
        const discovered = await autoAcquireProjectAssets(projectId);
        automationNotes.push(discovered.message);
      } catch (cause) {
        automationNotes.push(
          "Automatic background discovery was unavailable; native motion graphics will be used. " +
          (cause instanceof Error ? cause.message : ""),
        );
      }

      // Add only the transparent foreground stickers that the visual director
      // considers useful. The service enforces per-scene and per-run limits.
      try {
        const foreground = await autoGenerateProjectVisualLayers(projectId);
        automationNotes.push(foreground.message);
      } catch (cause) {
        automationNotes.push(
          "Automatic foreground stickers were unavailable; the reel will continue without them. " +
          (cause instanceof Error ? cause.message : ""),
        );
      }

      const [latestAssets] = await Promise.all([
        listProjectAssets(projectId),
        refreshProject(),
      ]);
      setAssets(latestAssets);
      setAssetDiscoveryMessage(automationNotes.join(" "));
      
      // Reuse a valid master track on retry or visual-only changes. Otherwise
      // generate once for the complete narration, never once per scene.
      if (!reusableVoiceover) {
        const generated = await generateProjectVoiceover(projectId, {
          voice: "Iapetus",
          style: "clear, confident Indian Hinglish narration with natural Hindi-English code-switching, crisp diction and a steady medium pace",
        });
        setAssets((current) => [
          generated.asset,
          ...current.filter((asset) => !asset.originalName.startsWith("project-voiceover-")),
        ]);
      }
      const job = await createProjectRenderJob(projectId);
      setRenderJobs((current) => [job, ...current.filter((item) => item.id !== job.id)].slice(0, 20));
      await refreshProject();
      return true;
    } catch (cause) {
      setRenderQueueError(cause instanceof Error
        ? "Scenes are saved, but automatic production could not finish: " + cause.message
        : "Scenes are saved, but automatic production could not finish.");
      return false;
    } finally {
      setQueueingRender(false);
    }
  }

  async function handleStartRender() {
    if (hasActiveRender) return;
    setQueueingRender(true);
    setRenderQueueError(null);
    try {
      const job = await createProjectRenderJob(projectId);
      setRenderJobs((current) => [job, ...current.filter((item) => item.id !== job.id)].slice(0, 20));
    } catch (cause) {
      setRenderQueueError(cause instanceof Error ? cause.message : "Unable to queue this render.");
    } finally {
      setQueueingRender(false);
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

  const latestVersion = project.versions[0]?.version ?? 1;
  const latestCompletedRender = renderJobs.find((job) => job.status === "COMPLETED");

  return (
    <main className="studio-page">
      <header className="page-topbar detail-topbar">
        <div>
          <Link className="back-link" href="/projects">← All projects</Link>
          <p className="overline">PROJECT / {project.id.slice(-8).toUpperCase()}</p>
          <h1>{project.title}</h1>
          <p className="page-description">{project.description || "No project description has been added."}</p>
          <button className="text-action" type="button" onClick={() => setProjectFormOpen((open) => !open)}>
            {projectFormOpen ? "Close project details" : "Edit project details"}
          </button>
        </div>
        <div className="detail-actions">
          <label className="status-control">
            <span>PROJECT STATUS</span>
            <select
              value={project.status}
              disabled={saving || project.status === "ARCHIVED"}
              onChange={(event) => void handleStatusChange(event.target.value as ProjectStatusValue)}
            >
              {editableStatuses.map((status) => <option value={status} key={status}>{readable(status)}</option>)}
              {project.status === "ARCHIVED" && <option value="ARCHIVED">Archived</option>}
            </select>
          </label>
          <button className="danger-button" type="button" disabled={saving || project.status === "ARCHIVED"} onClick={() => void handleArchive()}>
            Archive
          </button>
        </div>
      </header>

      {error && <div className="error-panel"><strong>Action could not be completed.</strong><span>{error}</span></div>}

      <section className="visual-template-panel">
        <div className="visual-template-heading">
          <div>
            <p className="overline">ART DIRECTION / 11 DISTINCT SYSTEMS</p>
            <h2>Choose your video template</h2>
            <p>Each template changes the rendered colour system, typography, graphic language, caption treatment and scene transitions.</p>
          </div>
          <span className="visual-template-current">{savingTemplate ? "APPLYING…" : "ACTIVE / " + project.visualTemplate.replaceAll("_", " ")}</span>
        </div>
        {templateError && <div className="inline-error">{templateError}</div>}
        {templateNotice && <div className="inline-success">{templateNotice}</div>}
        <div className="visual-template-grid">
          {VISUAL_TEMPLATE_OPTIONS.map((template) => {
            const selected = project.visualTemplate === template.id;
            return (
              <button
                className={"visual-template-card" + (selected ? " is-selected" : "")}
                key={template.id}
                type="button"
                aria-pressed={selected}
                disabled={savingTemplate || project.status === "ARCHIVED"}
                onClick={() => void handleVisualTemplateChange(template.id)}
              >
                <span className="visual-template-preview" style={{ background: template.background, color: template.text, fontFamily: template.fontFamily }}>
                  <span className="visual-template-preview-index" style={{ color: template.accent }}>AN / 0{VISUAL_TEMPLATE_OPTIONS.indexOf(template) + 1}</span>
                  <span className="visual-template-preview-title">{template.id === "LIVE_HEATMAP" ? "LIVE GRID" : template.id === "TERMINAL_GREEN" ? ">_ SYSTEM" : template.id === "PAPER_CUT" ? "CUT / PASTE" : template.id === "CINEMA_STILL" ? "FRAME ONE" : template.id === "DATA_LAB" ? "DATA / FLOW" : template.id === "ORBITAL_3D" ? "IN ORBIT" : template.id === "POP_BRUTALIST" ? "LOUD IDEA" : template.id === "MAGAZINE_COLLAGE" ? "THE SIGNAL" : template.id === "MINIMAL_MONO" ? "LESS / MORE" : template.id === "NEON_CYBER" ? "LIVE / NOW" : "NOIR / FORM"}</span>
                  <span className="visual-template-preview-rule" style={{ background: template.accent }} />
                  <span className="visual-template-preview-swatches">
                    <i style={{ background: template.accent }} />
                    <i style={{ background: template.accentAlt }} />
                    <i style={{ background: template.accentWarm }} />
                  </span>
                </span>
                <span className="visual-template-card-copy">
                  <strong>{template.name}</strong>
                  <small>{template.description}</small>
                  <em>{selected ? "SELECTED" : "USE THIS TEMPLATE"}</em>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {projectFormOpen && (
        <form className="create-project-panel metadata-form" onSubmit={handleProjectMetadataSave}>
          <div className="panel-heading"><div><p className="overline">PROJECT SETTINGS</p><h2>Edit project details</h2></div></div>
          <div className="form-grid metadata-grid">
            <label className="field-label">
              Project title
              <input required maxLength={160} value={projectTitle} onChange={(event) => setProjectTitle(event.target.value)} />
            </label>
            <label className="field-label full-field">
              Description
              <textarea rows={3} maxLength={4000} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} />
            </label>
          </div>
          <div className="form-actions">
            <button className="secondary-button" type="button" onClick={() => { setProjectTitle(project.title); setProjectDescription(project.description ?? ""); setProjectFormOpen(false); }}>Cancel</button>
            <button className="primary-button" type="submit" disabled={saving || !projectTitle.trim()}>{saving ? "Saving…" : "Save project details"}</button>
          </div>
        </form>
      )}

      <section className="project-overview-grid">
        <div className="overview-stat"><span>ASPECT RATIO</span><strong>{project.aspectRatio}</strong></div>
        <div className="overview-stat"><span>FRAME RATE</span><strong>{project.fps} FPS</strong></div>
        <div className="overview-stat"><span>CANVAS</span><strong>{project.width} × {project.height}</strong></div>
        <div className="overview-stat"><span>PROJECT VERSION</span><strong>v{latestVersion}</strong></div>
      </section>

      <StoryboardGenerator
        projectId={projectId}
        visualTemplate={project.visualTemplate}
        existingScenes={project.scenes}
        onApply={saveScenes}
        onProduce={handleAutoProduce}
        disabled={saving || queueingRender || project.status === "ARCHIVED"}
      />

      <ProjectVoiceoverGenerator
        projectId={projectId}
        scenes={project.scenes}
        currentVoiceover={projectVoiceoverAsset}
        disabled={saving || queueingRender || project.status === "ARCHIVED"}
        onGenerated={(asset) => setAssets((current) => [asset, ...current.filter((item) => !item.originalName.startsWith("project-voiceover-"))])}
      />

      <SceneTimeline
        visualTemplate={project.visualTemplate}
        scenes={project.scenes}
        width={project.width}
        height={project.height}
        fps={project.fps}
        masterVoiceoverUrl={projectVoiceoverAsset ? getAssetContentUrl(projectVoiceoverAsset.id) : null}
        masterVoiceoverDurationSeconds={projectVoiceoverAsset?.durationSeconds ?? null}
        masterVoiceoverAlignment={projectVoiceoverAlignment}
        masterMusicUrl={backgroundMusicAsset ? getAssetContentUrl(backgroundMusicAsset.id) : null}
        masterMusicVolume={backgroundMusicVolume}
        masterMusicFadeInSeconds={backgroundMusicFadeInSeconds}
        masterMusicFadeOutSeconds={backgroundMusicFadeOutSeconds}
        masterAudioLayers={audioLayerPreviews}
        onEditScene={openEditSceneForm}
        onReorderScenes={handleTimelineReorder}
        disabled={saving || project.status === "ARCHIVED"}
      />

      <section className="asset-panel">
        <div className="section-heading-row">
          <div><p className="overline">MEDIA LIBRARY</p><h2>Project assets <span>{assets.length.toString().padStart(2, "0")}</span></h2></div>
          <div className="asset-header-actions">
            <button className="primary-button asset-auto-button" type="button" onClick={() => void handleAutoAssetDiscovery()} disabled={discoveringAssets || project.status === "ARCHIVED" || project.scenes.length === 0}>
              {discoveringAssets ? "Creating visuals…" : "✦ Auto-create visuals"}
            </button>
          <label className={`primary-button upload-button${uploadingAsset ? " is-disabled" : ""}`}>
            {uploadingAsset ? "Uploading…" : "+ Upload asset"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/mpeg,audio/wav,audio/x-wav,audio/aac,audio/mp4,font/woff,font/woff2,font/ttf,font/otf"
              disabled={uploadingAsset || project.status === "ARCHIVED"}
              onChange={(event) => void handleAssetUpload(event)}
            />
          </label>
          </div>
        </div>
        <p className="asset-intro">Your uploaded images and videos are matched to scenes when you run Auto-create visuals or Auto-produce MP4. New uploads can replace backgrounds added automatically; manually selected scene media is preserved. For exact control, choose a file in that scene’s Background image selector. AI-generated visuals and licensed discovery fill scenes that still need media.</p>
        <div className="asset-source-fields">
          <label className="field-label">
            Asset licence
            <select value={assetLicense} onChange={(event) => setAssetLicense(event.target.value as AssetSourceMetadata["license"])}>
              <option value="UNVERIFIED">Not verified yet</option>
              <option value="ORIGINAL">I created / own this asset</option>
              <option value="PDM">Public Domain Mark</option>
              <option value="CC0">CC0</option>
              <option value="CC_BY">Creative Commons BY</option>
              <option value="CC_BY_SA">Creative Commons BY-SA</option>
              <option value="OPENVERSE">Openverse (verify source licence)</option>
              <option value="PEXELS">Pexels licence</option>
              <option value="PIXABAY">Pixabay Content License</option>
              <option value="MIXKIT">Mixkit Free License</option>
              <option value="OTHER_PERMISSION">Other permission</option>
            </select>
          </label>
          <label className="field-label">
            Source URL <span className="optional-label">OPTIONAL</span>
            <input type="url" maxLength={500} value={assetSourceUrl} onChange={(event) => setAssetSourceUrl(event.target.value)} placeholder="https://source-of-the-asset.example" />
          </label>
          <label className="field-label">
            Attribution <span className="optional-label">OPTIONAL</span>
            <input maxLength={300} value={assetAttribution} onChange={(event) => setAssetAttribution(event.target.value)} placeholder="Creator name or required credit" />
          </label>
        </div>
        <p className="field-help">Record the licence before using third-party assets commercially. Uploading a file does not grant usage rights.</p>
        <div className="asset-library-tools">
          <label className="asset-search-field">
            <span aria-hidden="true">⌕</span>
            <input value={assetSearch} onChange={(event) => setAssetSearch(event.target.value)} placeholder="Search project assets…" aria-label="Search project assets" />
          </label>
          <div className="asset-filter-tabs" role="group" aria-label="Filter project assets">
            {(["ALL", "IMAGE", "VIDEO", "AUDIO", "FONT"] as const).map((type) => (
              <button key={type} type="button" className={assetTypeFilter === type ? "is-active" : ""} onClick={() => setAssetTypeFilter(type)}>
                {type === "ALL" ? "All" : type === "IMAGE" ? "Images" : type === "VIDEO" ? "Video" : type === "AUDIO" ? "Audio" : "Fonts"}
              </button>
            ))}
          </div>
        </div>
        <p className="asset-results-count">Showing {filteredAssets.length} of {assets.length} project assets</p>
        {assetError && <div className="inline-error">{assetError}</div>}
        {assetDiscoveryMessage && <div className="inline-success">{assetDiscoveryMessage}</div>}
        {assetsLoading ? (
          <div className="asset-empty"><span className="loading-mark" /> Loading media library…</div>
        ) : filteredAssets.length ? (
          <div className="asset-grid">
            {filteredAssets.map((asset) => (
              <article className="asset-card" key={asset.id}>
                {asset.type === "IMAGE" ? (
                  <img className="asset-preview" crossOrigin="use-credentials" src={getAssetContentUrl(asset.id)} alt={asset.originalName} loading="lazy" />
                ) : (
                  <div className="asset-preview asset-placeholder">
                    <span>{asset.type === "VIDEO" ? "▶" : asset.type === "AUDIO" ? "♫" : "Aa"}</span>
                    <small>{asset.type}</small>
                  </div>
                )}
                <div className="asset-card-body">
                  <strong title={asset.originalName}>{asset.originalName}</strong>
                  <span>{formatAssetSize(asset.sizeBytes)} · {asset.mimeType}</span>
                  {(() => {
                    const source = getAssetSourceDetails(asset);
                    if (!source) return null;
                    return (
                      <>
                        <span className={source.license === "UNVERIFIED" ? "asset-card-license is-unverified" : "asset-card-license"}>
                          {source.license === "UNVERIFIED" ? "⚠ " : "✓ "}{readableAssetLicense(source.license)}
                        </span>
                        {source.sourceUrl && <a className="asset-card-source" href={source.sourceUrl} target="_blank" rel="noreferrer">View original source</a>}
                        {source.licenseUrl && <a className="asset-card-source" href={source.licenseUrl} target="_blank" rel="noreferrer">View licence terms</a>}
                        {source.provider && <span className="asset-card-source">Provider: {source.provider}{source.model ? " · " + source.model : ""}</span>}
                        {source.attribution && <span className="asset-card-source">Credit: {source.attribution}</span>}
                      </>
                    );
                  })()}
                  <div className="asset-card-actions">
                    <a className="text-action" href={getAssetDownloadUrl(asset.id)}>Download</a>
                    <button className="text-action danger-text-action" type="button" onClick={() => void handleAssetDelete(asset)}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="asset-empty">{assets.length ? "No assets match the selected search or filter." : "No media yet. Use Auto-find visuals to discover scene imagery, or upload your own assets."}</div>
        )}
      </section>

      <section className="audio-studio-panel">
        <div className="section-heading-row">
          <div><p className="overline">AUDIO MIXER</p><h2>Music & sound effects <span>{String(audioLayers.length + (backgroundMusicAssetId ? 1 : 0)).padStart(2, "0")}</span></h2></div>
          <div className="asset-header-actions">
            <button
              className="primary-button asset-auto-button"
              type="button"
              onClick={() => void handleAutoAudioGeneration()}
              disabled={generatingProjectAudio || savingAudioSettings || saving || project.status === "ARCHIVED" || project.scenes.length === 0}
            >
              {generatingProjectAudio ? "Creating audio…" : "✦ Auto-create music & SFX"}
            </button>
            <span className="audio-track-status">{backgroundMusicAssetId ? "TRACK SELECTED" : "NO MUSIC TRACK"}</span>
          </div>
        </div>
        <p className="asset-intro">Create an original instrumental music bed and timed sound effects automatically. Adjust the mix below; manual audio uploads are optional.</p>
        {audioAutomationMessage && <div className="inline-success">{audioAutomationMessage}</div>}
        <form onSubmit={handleBackgroundMusicSave}>
          <div className="audio-studio-fields">
            <label className="field-label audio-track-select">
              Music track
              <select value={backgroundMusicAssetId} onChange={(event) => setBackgroundMusicAssetId(event.target.value)} disabled={assetsLoading || savingAudioSettings}>
                <option value="">No background music</option>
                {backgroundMusicAssets.map((asset) => (
                  <option value={asset.id} key={asset.id}>{asset.originalName}</option>
                ))}
              </select>
              <span className="field-help">Use Auto-create music & SFX above for an original soundtrack, or choose an audio asset from the library.</span>
            </label>
            <label className="field-label audio-range-field">
              <span>Music volume <strong>{Math.round(backgroundMusicVolume * 100)}%</strong></span>
              <input type="range" min="0" max="0.5" step="0.01" value={backgroundMusicVolume} onChange={(event) => setBackgroundMusicVolume(Number(event.target.value))} disabled={savingAudioSettings || !backgroundMusicAssetId} />
              <span className="field-help">Kept low by default so the narration stays clear.</span>
            </label>
            <label className="field-label">
              Fade in (seconds)
              <input type="number" min="0" max="10" step="0.25" value={backgroundMusicFadeInSeconds} onChange={(event) => setBackgroundMusicFadeInSeconds(Number(event.target.value))} disabled={savingAudioSettings || !backgroundMusicAssetId} />
            </label>
            <label className="field-label">
              Fade out (seconds)
              <input type="number" min="0" max="10" step="0.25" value={backgroundMusicFadeOutSeconds} onChange={(event) => setBackgroundMusicFadeOutSeconds(Number(event.target.value))} disabled={savingAudioSettings || !backgroundMusicAssetId} />
            </label>
          </div>
          <div className="audio-layer-manager">
            <div className="audio-layer-heading">
              <div><strong>Sound effects & ambience</strong><span>{audioLayers.length} / 12 layers</span></div>
              <label className="audio-layer-add">
                <span>+ Add audio layer</span>
                <select
                  aria-label="Add a sound effect or ambience asset"
                  value=""
                  disabled={savingAudioSettings || audioLayers.length >= 12 || availableSoundEffectAssets.length === 0}
                  onChange={(event) => {
                    const assetId = event.target.value;
                    if (assetId) addAudioLayer(assetId);
                  }}
                >
                  <option value="">Choose an uploaded audio asset…</option>
                  {availableSoundEffectAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>{asset.originalName}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="field-help">Place short impacts, whooshes, clicks and ambient beds at exact times on the reel timeline. Use separate uploaded audio assets for each layer.</p>
            {audioLayers.length === 0 ? (
              <div className="audio-layer-empty">No sound effects yet. Use Auto-create music & SFX to add original timed effects, or upload your own clips.</div>
            ) : (
              <div className="audio-layer-list">
                {audioLayers.map((layer, index) => {
                  const asset = assets.find((candidate) => candidate.id === layer.assetId);
                  return (
                    <article className="audio-layer-row" key={layer.id}>
                      <div className="audio-layer-row-heading">
                        <div><span className="audio-layer-number">{String(index + 1).padStart(2, "0")}</span><strong>{asset?.originalName ?? "Missing audio asset"}</strong></div>
                        <button className="text-action danger-text-action" type="button" disabled={savingAudioSettings} onClick={() => setAudioLayers((current) => current.filter((item) => item.id !== layer.id))}>Remove</button>
                      </div>
                      <div className="audio-layer-controls">
                        <label className="field-label">
                          Layer type
                          <select value={layer.kind} onChange={(event) => updateAudioLayer(layer.id, { kind: event.target.value as ProjectAudioLayerInput["kind"] })} disabled={savingAudioSettings}>
                            <option value="SFX">Sound effect</option>
                            <option value="AMBIENCE">Ambience</option>
                          </select>
                        </label>
                        <label className="field-label">
                          Start (seconds)
                          <input type="number" min="0" max={Math.max(0, 180 - layer.durationSeconds)} step="0.1" value={layer.startSeconds} onChange={(event) => updateAudioLayer(layer.id, { startSeconds: Number(event.target.value) })} disabled={savingAudioSettings} />
                        </label>
                        <label className="field-label">
                          Duration (seconds)
                          <input type="number" min="0.1" max="180" step="0.1" value={layer.durationSeconds} onChange={(event) => updateAudioLayer(layer.id, { durationSeconds: Number(event.target.value) })} disabled={savingAudioSettings} />
                        </label>
                        <label className="field-label audio-range-field">
                          <span>Volume <strong>{Math.round(layer.volume * 100)}%</strong></span>
                          <input type="range" min="0" max="1" step="0.01" value={layer.volume} onChange={(event) => updateAudioLayer(layer.id, { volume: Number(event.target.value) })} disabled={savingAudioSettings} />
                        </label>
                        <label className="field-label">
                          Fade in (s)
                          <input type="number" min="0" max={Math.max(0, layer.durationSeconds - layer.fadeOutSeconds)} step="0.05" value={layer.fadeInSeconds} onChange={(event) => updateAudioLayer(layer.id, { fadeInSeconds: Number(event.target.value) })} disabled={savingAudioSettings} />
                        </label>
                        <label className="field-label">
                          Fade out (s)
                          <input type="number" min="0" max={Math.max(0, layer.durationSeconds - layer.fadeInSeconds)} step="0.05" value={layer.fadeOutSeconds} onChange={(event) => updateAudioLayer(layer.id, { fadeOutSeconds: Number(event.target.value) })} disabled={savingAudioSettings} />
                        </label>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
          {audioSettingsError && <div className="inline-error">{audioSettingsError}</div>}
          <div className="form-actions">
            <button className="secondary-button" type="button" disabled={savingAudioSettings} onClick={() => {
              setBackgroundMusicAssetId(project.backgroundMusicAssetId ?? "");
              setBackgroundMusicVolume(project.backgroundMusicVolume ?? 0.16);
              setBackgroundMusicFadeInSeconds(project.backgroundMusicFadeInSeconds ?? 1.5);
              setBackgroundMusicFadeOutSeconds(project.backgroundMusicFadeOutSeconds ?? 2);
              setAudioLayers(project.audioLayers ?? []);
              setAudioSettingsError(null);
            }}>Reset</button>
            <button className="primary-button" type="submit" disabled={savingAudioSettings || saving || project.status === "ARCHIVED"}>
              {savingAudioSettings ? "Saving mix…" : "Save audio mix"}
            </button>
          </div>
        </form>
      </section>

      <section className="render-panel">
        <div className="section-heading-row">
          <div><p className="overline">VIDEO OUTPUT</p><h2>Render queue <span>{renderJobs.length.toString().padStart(2, "0")}</span></h2></div>
          <button className="primary-button" type="button" disabled={queueingRender || hasActiveRender || saving || project.scenes.length === 0 || project.status === "ARCHIVED"} onClick={() => void handleStartRender()}>
            {queueingRender ? "Queueing…" : hasActiveRender ? "Render in progress" : "Render video"}
          </button>
        </div>
        <p className="render-intro">A render uses the current saved scenes and canvas settings. The background worker must be running to process queued jobs.</p>
        {renderQueueError && <div className="inline-error">{renderQueueError}</div>}
        {latestCompletedRender && (
          <div className="render-playback-panel">
            <div className="render-playback-heading">
              <div><p className="overline">LATEST RENDER OUTPUT</p><strong>Render playback</strong></div>
              <span>MP4 · {formatDate(latestCompletedRender.createdAt)}</span>
            </div>
            <video
              crossOrigin="use-credentials"
              className="render-video-player"
              controls
              playsInline
              preload="metadata"
              src={getRenderPreviewUrl(latestCompletedRender.id)}
            >
              Your browser does not support MP4 playback.
            </video>
          </div>
        )}
        {renderJobs.length > 0 ? (
          <div className="render-job-list">
            {renderJobs.map((job) => (
              <article className="render-job-card" key={job.id}>
                <div className="render-job-top">
                  <div><strong>Render {job.id.slice(-8).toUpperCase()}</strong><small>{formatDate(job.createdAt)}</small></div>
                  <span className={`job-status job-status-${job.status.toLowerCase()}`}>{readable(job.status)}</span>
                </div>
                <div className="render-progress-track" role="progressbar" aria-label="Render progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={job.progress}>
                  <span style={{ width: `${job.progress}%` }} />
                </div>
                <div className="render-job-bottom">
                  <span>{job.progress}% complete · attempt {job.attemptCount}</span>
                  {job.status === "COMPLETED" && <a className="text-action" href={getRenderDownloadUrl(job.id)}>Download MP4 ↗</a>}
                </div>
                {job.status === "FAILED" && job.errorMessage && <p className="render-job-error">{job.errorMessage}</p>}
              </article>
            ))}
          </div>
        ) : (
          <div className="render-empty">No renders yet. Save at least one scene, then render the project to create its first MP4.</div>
        )}
      </section>

      <div className="detail-content-grid">
        <section className="scene-section">
          <div className="section-heading-row">
            <div><p className="overline">VIDEO STRUCTURE</p><h2>Scenes <span>{project.scenes.length.toString().padStart(2, "0")}</span></h2></div>
            <button className="primary-button" type="button" disabled={saving} onClick={() => sceneFormOpen ? setSceneFormOpen(false) : openNewSceneForm()}>
              {sceneFormOpen ? "Close" : "+ Add scene"}
            </button>
          </div>

          {sceneFormOpen && (
            <form className="create-project-panel scene-form" onSubmit={handleSceneSave}>
              <div className="panel-heading">
                <div><p className="overline">{editingSceneId ? "EDIT SCENE" : "NEW SCENE"}</p><h2>{editingSceneId ? "Update scene" : "Add a scene"}</h2></div>
                <span className="panel-index">{editingSceneId ? "SCENE / EDIT" : `SCENE / ${String(project.scenes.length + 1).padStart(2, "0")}`}</span>
              </div>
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
                <label className="field-label">
                  Kicker / eyebrow <span className="optional-label">OPTIONAL</span>
                  <input maxLength={100} value={sceneKicker} onChange={(event) => setSceneKicker(event.target.value)} placeholder="Small contextual label" />
                </label>
                <label className="field-label">
                  Accent colour
                  <input type="color" value={sceneAccentColor} onChange={(event) => setSceneAccentColor(event.target.value)} />
                </label>
                <label className="field-label full-field">
                  Supporting text <span className="optional-label">OPTIONAL</span>
                  <input maxLength={240} value={sceneBody} onChange={(event) => setSceneBody(event.target.value)} placeholder="Supporting on-screen text" />
                </label>
                <label className="field-label full-field">
                  Narration <span className="optional-label">OPTIONAL</span>
                  <textarea rows={3} maxLength={6000} value={sceneNarration} onChange={(event) => setSceneNarration(event.target.value)} placeholder="Voiceover for this scene" />
                  <span className="field-help">This narration is also rendered as on-screen captions with estimated timing.</span>
                </label>
                <SceneVoiceoverGenerator
                  projectId={projectId}
                  sceneId={editingSceneId}
                  narration={sceneNarration}
                  currentAudioAsset={
                    project.scenes
                      .find((scene) => scene.id === editingSceneId)
                      ?.assets.find((assignment) => assignment.asset.type === "AUDIO")?.asset ?? null
                  }
                  disabled={saving || project.status === "ARCHIVED"}
                  onGenerated={(asset) => {
                    setAssets((current) => [asset, ...current.filter((item) => item.id !== asset.id)]);
                    setSelectedAudioAssetId(asset.id);
                    void refreshProject();
                  }}
                />
                <label className="field-label full-field">
                  Visual direction <span className="optional-label">OPTIONAL</span>
                  <textarea rows={2} maxLength={3000} value={sceneVisualBrief} onChange={(event) => setSceneVisualBrief(event.target.value)} placeholder="Describe the motion, layout or visual assets this scene needs" />
                </label>
                <label className="field-label">
                  Scene transition
                  <select value={sceneTransition} onChange={(event) => setSceneTransition(event.target.value as SceneTransition)} disabled={saving || project.status === "ARCHIVED"}>
                    <option value="CUT">Clean cut</option>
                    <option value="WIPE">Motion wipe</option>
                    <option value="ZOOM">Zoom reveal</option>
                    <option value="GLITCH">Controlled glitch</option>
                    <option value="LIGHT_SWEEP">Light sweep</option>
                  </select>
                  <span className="field-help">A short 0.45-second transition at the start of this scene.</span>
                </label>
                <label className="field-label full-field scene-presenter-toggle">
                  <input
                    type="checkbox"
                    checked={scenePresenterEnabled}
                    onChange={(event) => setScenePresenterEnabled(event.target.checked)}
                    disabled={saving || project.status === "ARCHIVED"}
                  />
                  <span><strong>Show anime presenter</strong><small>Use speech-timed mouth poses and hand gestures alongside the animated typography.</small></span>
                </label>
                <div className="scene-motion-controls full-field">
                  <label className="field-label">
                    Visual mask reveal
                    <select value={sceneMaskReveal} onChange={(event) => setSceneMaskReveal(event.target.value as MaskReveal)} disabled={saving || project.status === "ARCHIVED"}>
                      <option value="NONE">No mask</option>
                      <option value="CIRCLE">Circular reveal</option>
                      <option value="DIAGONAL">Diagonal wipe mask</option>
                      <option value="SPLIT">Centre split reveal</option>
                      <option value="STRIPES">Animated stripes</option>
                    </select>
                    <span className="field-help">Reveals the main visual over 0.62 seconds.</span>
                  </label>
                  <label className="field-label">
                    Particle field
                    <select value={particleMode} onChange={(event) => setParticleMode(event.target.value as ParticleMode)} disabled={saving || project.status === "ARCHIVED"}>
                      <option value="NONE">No particles</option>
                      <option value="DUST">Ambient dust</option>
                      <option value="DIGITAL">Digital signals</option>
                      <option value="SPARKS">Soft spark bursts</option>
                    </select>
                    <span className="field-help">Subtle motion texture behind the text, never over the main copy.</span>
                  </label>
                </div>
                <label className="field-label">
                  Headline animation
                  <select value={titleMotion} onChange={(event) => setTitleMotion(event.target.value as TitleMotion)} disabled={saving || project.status === "ARCHIVED"}>
                    <option value="WORD_STAGGER">Word stagger</option>
                    <option value="TYPE_ON">Character reveal</option>
                    <option value="POP_BURST">Pop burst</option>
                    <option value="ROTATE_IN">Rotate in</option>
                    <option value="FLIP_UP">Flip up</option>
                    <option value="SLIDE_UP">Slide up</option>
                  </select>
                  <span className="field-help">Controls how the main headline enters the frame.</span>
                </label>
                <MotionAssetLibrary
                  selectedPresetId={selectedMotionAssetId}
                  onSelect={(preset) => {
                    setSelectedMotionAssetId(preset?.id ?? "");
                    setSceneVisualType("KINETIC_TYPOGRAPHY");
                  }}
                  disabled={saving || project.status === "ARCHIVED"}
                />
                <label className="field-label full-field">
                  Background image <span className="optional-label">OPTIONAL</span>
                  <select
                    value={selectedImageAssetId}
                    onChange={(event) => {
                      setSelectedImageAssetId(event.target.value);
                      if (event.target.value) setSelectedVideoAssetId("");
                    }}
                    disabled={assetsLoading}
                  >
                    <option value="">No background image</option>
                    {assets.filter((asset) => asset.type === "IMAGE").map((asset) => (
                      <option value={asset.id} key={asset.id} disabled={sceneVisualLayers.some((layer) => layer.assetId === asset.id)}>{asset.originalName}</option>
                    ))}
                  </select>
                  <span className="field-help">The selected image is placed behind the scene typography when rendering.</span>
                </label>
                <label className="field-label full-field">
                  Background video <span className="optional-label">OPTIONAL</span>
                  <select
                    value={selectedVideoAssetId}
                    onChange={(event) => {
                      setSelectedVideoAssetId(event.target.value);
                      if (event.target.value) setSelectedImageAssetId("");
                    }}
                    disabled={assetsLoading}
                  >
                    <option value="">No background video</option>
                    {assets.filter((asset) => asset.type === "VIDEO").map((asset) => (
                      <option value={asset.id} key={asset.id}>{asset.originalName}</option>
                    ))}
                  </select>
                  <span className="field-help">The clip fills the scene duration and loops when needed. Original clip audio is not included in the render yet.</span>
                </label>
                <section className="scene-visual-layer-panel full-field">
                  <div className="scene-visual-layer-heading">
                    <div>
                      <p className="overline">FOREGROUND COMPOSITION</p>
                      <strong>Animated stickers &amp; visual layers <span>{sceneVisualLayers.length}/5</span></strong>
                      <p className="field-help">Generate a transparent AI sticker automatically or add an existing image. Each layer has independent placement, timing and animation.</p>
                    </div>
                    <div className="scene-visual-layer-actions">
                      <button
                        className="primary-button scene-visual-layer-generate"
                        type="button"
                        onClick={() => void handleGenerateVisualLayers()}
                        disabled={saving || generatingVisualLayers || project.status === "ARCHIVED" || project.scenes.length === 0}
                      >
                        {generatingVisualLayers ? "Generating…" : "✦ Generate AI stickers"}
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={addSceneVisualLayer}
                        disabled={saving || assetsLoading || sceneVisualLayers.length >= 5 || !assets.some((asset) => asset.type === "IMAGE" && asset.id !== selectedImageAssetId && !sceneVisualLayers.some((layer) => layer.assetId === asset.id))}
                      >
                        + Add existing
                      </button>
                    </div>
                  </div>
                  {visualLayerGenerationMessage && <p className="inline-success visual-layer-result">{visualLayerGenerationMessage}</p>}
                  {sceneVisualLayers.length > 0 ? (
                    <div className="scene-visual-layer-list">
                      {sceneVisualLayers.map((layer, index) => (
                        <article className="scene-visual-layer-card" key={layer.id}>
                          <div className="scene-visual-layer-top">
                            <div className="scene-visual-layer-preview">
                              {(() => {
                                const asset = assets.find((candidate) => candidate.id === layer.assetId);
                                return asset ? <img crossOrigin="use-credentials" src={getAssetContentUrl(asset.id)} alt="" /> : <span>#{index + 1}</span>;
                              })()}
                            </div>
                            <div className="scene-visual-layer-title">
                              <strong>Layer {String(index + 1).padStart(2, "0")}</strong>
                              <small>{layer.loop === "NONE" ? "Timed visual" : layer.loop.toLowerCase() + " motion"}</small>
                            </div>
                            <button className="text-action danger-text-action" type="button" onClick={() => removeSceneVisualLayer(layer.id)} disabled={saving}>Remove</button>
                          </div>
                          <div className="scene-visual-layer-fields">
                            <label className="field-label full-field">
                              Image / sticker
                              <select
                                value={layer.assetId}
                                onChange={(event) => updateSceneVisualLayer(layer.id, { assetId: event.target.value })}
                                disabled={saving || assetsLoading}
                              >
                                {assets.filter((asset) => asset.type === "IMAGE").map((asset) => (
                                  <option
                                    value={asset.id}
                                    key={asset.id}
                                    disabled={asset.id === selectedImageAssetId || sceneVisualLayers.some((other) => other.id !== layer.id && other.assetId === asset.id)}
                                  >
                                    {asset.originalName}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="field-label">
                              Layer role
                              <select value={layer.role} onChange={(event) => updateSceneVisualLayer(layer.id, { role: event.target.value as ProjectVisualLayerInput["role"] })} disabled={saving}>
                                <option value="STICKER">Sticker</option>
                                <option value="ICON">Icon / symbol</option>
                                <option value="OVERLAY">Foreground overlay</option>
                              </select>
                            </label>
                            <label className="field-label">
                              Placement
                              <select
                                value={layer.x.toFixed(2) + "," + layer.y.toFixed(2)}
                                onChange={(event) => {
                                  const [x, y] = event.target.value.split(",").map(Number);
                                  updateSceneVisualLayer(layer.id, { x: x ?? layer.x, y: y ?? layer.y });
                                }}
                                disabled={saving}
                              >
                                <option value="0.08,0.24">Top left</option>
                                <option value="0.69,0.24">Top right</option>
                                <option value="0.08,0.42">Middle left</option>
                                <option value="0.69,0.42">Middle right</option>
                                <option value="0.08,0.62">Lower left</option>
                                <option value="0.69,0.62">Lower right</option>
                              </select>
                            </label>
                            <label className="field-label">
                              Size <strong>{Math.round(layer.width * 100)}%</strong>
                              <input type="range" min="5" max="60" value={Math.round(layer.width * 100)} onChange={(event) => updateSceneVisualLayer(layer.id, { width: Number(event.target.value) / 100, height: Number(event.target.value) / 100 })} disabled={saving} />
                            </label>
                            <label className="field-label">
                              Entrance
                              <select value={layer.entrance} onChange={(event) => updateSceneVisualLayer(layer.id, { entrance: event.target.value as ProjectVisualLayerInput["entrance"] })} disabled={saving}>
                                <option value="NONE">Instant</option>
                                <option value="FADE">Fade</option>
                                <option value="POP">Pop</option>
                                <option value="SCALE_IN">Scale in</option>
                                <option value="SLIDE_UP">Slide up</option>
                                <option value="SLIDE_LEFT">Slide left</option>
                                <option value="ROTATE_IN">Rotate in</option>
                              </select>
                            </label>
                            <label className="field-label">
                              Loop motion
                              <select value={layer.loop} onChange={(event) => updateSceneVisualLayer(layer.id, { loop: event.target.value as ProjectVisualLayerInput["loop"] })} disabled={saving}>
                                <option value="NONE">None</option>
                                <option value="FLOAT">Float</option>
                                <option value="PULSE">Pulse</option>
                                <option value="ORBIT">Orbit</option>
                              </select>
                            </label>
                            <label className="field-label">
                              Exit
                              <select value={layer.exit} onChange={(event) => updateSceneVisualLayer(layer.id, { exit: event.target.value as ProjectVisualLayerInput["exit"] })} disabled={saving}>
                                <option value="NONE">None</option>
                                <option value="FADE">Fade out</option>
                                <option value="SCALE_OUT">Scale out</option>
                                <option value="SLIDE_DOWN">Slide down</option>
                              </select>
                            </label>
                            <label className="field-label">
                              Duration (s)
                              <input type="number" min="0.1" max={sceneDuration} step="0.1" value={layer.durationSeconds} onChange={(event) => updateSceneVisualLayer(layer.id, { durationSeconds: Number(event.target.value) })} disabled={saving} />
                            </label>
                            <label className="field-label audio-range-field">
                              <span>Opacity <strong>{Math.round(layer.opacity * 100)}%</strong></span>
                              <input type="range" min="0" max="1" step="0.01" value={layer.opacity} onChange={(event) => updateSceneVisualLayer(layer.id, { opacity: Number(event.target.value) })} disabled={saving} />
                            </label>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="field-help">No foreground layers yet. Use Auto-create visuals to build the media library, then select an image here.</p>
                  )}
                </section>
                <label className="field-label full-field">
                  Scene audio / voiceover <span className="optional-label">OPTIONAL</span>
                  <select
                    value={selectedAudioAssetId}
                    onChange={(event) => setSelectedAudioAssetId(event.target.value)}
                    disabled={assetsLoading}
                  >
                    <option value="">No scene audio</option>
                    {assets.filter((asset) => asset.type === "AUDIO" && asset.id !== backgroundMusicAssetId && !asset.originalName.startsWith("project-voiceover-")).map((asset) => (
                      <option value={asset.id} key={asset.id}>{asset.originalName}</option>
                    ))}
                  </select>
                  <span className="field-help">Audio starts with this scene, is trimmed to its duration, and receives silence if the clip ends early.</span>
                </label>
                <label className="field-label">
                  Duration (seconds)
                  <input type="number" min={1} max={120} value={sceneDuration} onChange={(event) => setSceneDuration(Number(event.target.value))} />
                </label>
              </div>
              <div className="form-actions">
                <button className="secondary-button" type="button" onClick={() => { setSceneFormOpen(false); resetSceneForm(); }}>Cancel</button>
                <button className="primary-button" type="submit" disabled={saving || !sceneTitle.trim()}>{saving ? "Saving…" : editingSceneId ? "Save scene" : "Add scene"}</button>
              </div>
            </form>
          )}

          {project.scenes.length ? (
            <div className="scene-list">
              {project.scenes.map((scene, index) => (
                <article className="scene-card" key={scene.id}>
                  <div className="scene-order">{String(scene.position + 1).padStart(2, "0")}</div>
                  <div className="scene-main">
                    <div className="scene-heading"><h3>{scene.title}</h3><span>{scene.durationSeconds}s</span></div>
                    {scene.headline && <p className="scene-headline">{scene.headline}</p>}
                    {scene.narration && <p className="scene-narration">{scene.narration}</p>}
                    {scene.visualBrief && <p className="scene-visual-brief">{scene.visualBrief}</p>}
                    {scene.assets.filter((assignment) => assignment.asset.type === "IMAGE").map((assignment) => {
                      const isVisualLayer = (scene.visualLayers ?? []).some((layer) => layer.assetId === assignment.assetId);
                      return (
                        <div className="scene-image-assignment" key={assignment.id}>
                          <img crossOrigin="use-credentials" src={getAssetContentUrl(assignment.assetId)} alt={assignment.asset.originalName} />
                          <span>{isVisualLayer ? "FOREGROUND · " : "BACKGROUND · "}{assignment.asset.originalName}</span>
                        </div>
                      );
                    })}
                    <div className="scene-tags"><span>{readable(scene.visualType)}</span><span>{scene.durationSeconds} seconds</span></div>
                    <div className="scene-actions">
                      <button className="text-action" type="button" disabled={saving} onClick={() => openEditSceneForm(scene)}>Edit scene</button>
                      <button className="text-action" type="button" disabled={saving || index === 0} onClick={() => void moveScene(scene.id, -1)}>Move up</button>
                      <button className="text-action" type="button" disabled={saving || index === project.scenes.length - 1} onClick={() => void moveScene(scene.id, 1)}>Move down</button>
                      <button className="text-action danger-text-action" type="button" disabled={saving} onClick={() => void handleDeleteScene(scene.id)}>Delete</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state compact-empty">
              <div className="empty-glyph">01/</div>
              <h2>No scenes yet</h2>
              <p>Start shaping this project by adding its first scene.</p>
              <button className="secondary-button" type="button" onClick={openNewSceneForm}>+ Add first scene</button>
            </div>
          )}
        </section>

        <aside className="version-panel">
          <p className="overline">PROJECT HISTORY</p>
          <h2>Versions</h2>
          <p className="panel-description">Every saved project change creates an immutable project snapshot.</p>
          <div className="version-list">
            {project.versions.map((version, index) => (
              <div className="version-item" key={version.version}>
                <span className="version-marker">{index === 0 ? "●" : "○"}</span>
                <div><strong>Version {version.version}</strong><small>{formatDate(version.createdAt)}</small></div>
                {index === 0 && <span className="latest-label">LATEST</span>}
              </div>
            ))}
          </div>
          <div className="version-note">Snapshots are retained in PostgreSQL. Compare and restore controls will be added in the version review module.</div>
        </aside>
      </div>
    </main>
  );
}
