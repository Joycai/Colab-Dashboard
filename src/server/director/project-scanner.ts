import 'server-only';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DIRECTOR_ASSET_CATEGORIES,
  type BlenderCameraNote,
  type DirectorAssetCategory,
  type DirectorProjectDetail,
  type DirectorProjectSummary,
  type DirectorShotItem,
  type ProjectCharacterLock,
  type ProjectMediaFile,
  type ProjectPrevisEntry,
  type ProjectPrevisModel,
  type ProjectReferenceEntity,
  type ProjectStyleBible,
  type PromptAnchorSnippet,
} from '@/lib/schemas/director';
import { readProjectState, resolveSafeProjectPath } from './project-store';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm']);
const MODEL_EXTS = new Set(['.glb', '.gltf', '.obj', '.blend']);

const IGNORED_TOP_DIRS = new Set(['99_archive', '00_inbox', 'node_modules']);

function toPosixRel(root: string, fullPath: string): string {
  return path.relative(root, fullPath).split(path.sep).join('/');
}

export function buildProjectFileUrl(projectId: string, relPath: string): string {
  return `/api/director/projects/${encodeURIComponent(projectId)}/file?rel=${encodeURIComponent(relPath)}`;
}

function blenderToThreeCoords(
  coords: [number, number, number],
): [number, number, number] {
  // Blender Z-up (x, y, z) -> Three.js Y-up (x, z, -y) matching export_yup=True
  return [
    Number(coords[0].toFixed(3)),
    Number(coords[2].toFixed(3)),
    Number((-coords[1]).toFixed(3)),
  ];
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readTextSafe(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch {
    return '';
  }
}

async function listSubDirs(dirPath: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

async function walkFiles(
  dirPath: string,
  options: { skipDirNames?: Set<string>; maxDepth?: number } = {},
  depth = 0,
): Promise<string[]> {
  const maxDepth = options.maxDepth ?? 6;
  if (depth > maxDepth) return [];
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (options.skipDirNames?.has(entry.name)) continue;
      const nested = await walkFiles(full, options, depth + 1);
      results.push(...nested);
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function toMediaFile(
  projectId: string,
  root: string,
  baseDir: string,
  fullPath: string,
  kind: 'image' | 'video' | 'model',
): Promise<ProjectMediaFile> {
  const stat = await fs.stat(fullPath);
  const relPath = toPosixRel(root, fullPath);
  const ext = path.extname(fullPath).toLowerCase();
  const relFromBase = path.dirname(path.relative(baseDir, fullPath));
  const group =
    relFromBase === '.' || relFromBase === ''
      ? 'root'
      : relFromBase.split(path.sep).join('/');
  return {
    relPath,
    name: path.basename(fullPath),
    group,
    kind,
    ext,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    url: buildProjectFileUrl(projectId, relPath),
  };
}

function splitMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return [];
  const inner = trimmed.endsWith('|') ? trimmed.slice(1, -1) : trimmed.slice(1);
  return inner.split('|').map((cell) => cell.trim());
}

function stripMdFormatting(text: string): string {
  return text
    .replace(/^`+|`+$/g, '')
    .replace(/^\*\*|\*\*$/g, '')
    .trim();
}

interface RegistryRow {
  id: string;
  category: string;
  displayName: string;
  status: string;
  relPath: string;
  notes: string;
}

function isSeparatorCell(value: string): boolean {
  return /^:?-{2,}:?$/.test(value);
}

function parseAssetRegistry(markdown: string): Map<string, RegistryRow> {
  const map = new Map<string, RegistryRow>();
  for (const line of markdown.split(/\r?\n/)) {
    const cells = splitMarkdownTableRow(line);
    if (cells.length < 5) continue;
    const rawId = stripMdFormatting(cells[0]);
    if (!rawId || rawId === 'Asset ID' || isSeparatorCell(rawId)) {
      continue;
    }
    map.set(rawId, {
      id: rawId,
      category: stripMdFormatting(cells[1]),
      displayName: stripMdFormatting(cells[2]),
      status: stripMdFormatting(cells[3]),
      relPath: stripMdFormatting(cells[4]),
      notes: cells[7] ? stripMdFormatting(cells[7]) : '',
    });
  }
  return map;
}

function extractTitleFromSpec(markdown: string, fallbackId: string): string {
  const h1 = /^#\s+(.+)$/m.exec(markdown);
  if (!h1) return fallbackId;
  const raw = h1[1].trim();
  const paren = /[（(]([^()（）]+)[)）]\s*$/.exec(raw);
  if (paren) {
    return paren[1].trim();
  }
  const dashSplit = raw.split(/\s*[—-]\s*/);
  return dashSplit[dashSplit.length - 1]?.replace(/`/g, '').trim() || fallbackId;
}

function extractHeightMeters(markdown: string): number | null {
  const match = /(?:估算身高|身高)[^\n\d]*(\d+(?:\.\d+)?)\s*m/i.exec(markdown);
  if (!match) return null;
  const val = Number.parseFloat(match[1]);
  return Number.isFinite(val) && val >= 0.4 && val <= 3.5 ? val : null;
}

function extractPromptAnchors(markdown: string): PromptAnchorSnippet[] {
  const anchors: PromptAnchorSnippet[] = [];
  const seen = new Set<string>();
  const lines = markdown.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const boldLabelMatch = /[-*]\s+\*\*([^*]+)\*\*\s*[:：]\s*(.*)$/.exec(line);
    if (!boldLabelMatch) continue;

    const label = boldLabelMatch[1].trim();
    const sameLineRest = boldLabelMatch[2];
    const inlineTicks = [...sameLineRest.matchAll(/`([^`]{40,})`/g)];
    if (inlineTicks.length > 0) {
      for (const m of inlineTicks) {
        const text = m[1].trim();
        if (!seen.has(text)) {
          seen.add(text);
          anchors.push({ label, text });
        }
      }
      continue;
    }

    // Check next indented line for standalone backtick prompt lock
    const nextLine = lines[i + 1];
    if (nextLine && /^\s+`([^`]{40,})`/.test(nextLine)) {
      const m = /^\s+`([^`]{40,})`/.exec(nextLine);
      if (m) {
        const text = m[1].trim();
        if (!seen.has(text)) {
          seen.add(text);
          anchors.push({ label, text });
        }
      }
    }
  }

  return anchors;
}

function parseStyleBible(markdown: string, relPath: string | null): ProjectStyleBible {
  if (!markdown) {
    return {
      relPath: null,
      rawMarkdown: '',
      visualStyleAnchors: '',
      globalNegativePrompt: '',
      characterLocks: [],
    };
  }

  // Extract visual style anchors from section 1 bullets with backticks
  const sec1Match = /##\s*1\..*?\n([\s\S]*?)(?=\n##\s|$)/.exec(markdown);
  const visualSnippets: string[] = [];
  if (sec1Match) {
    for (const m of sec1Match[1].matchAll(/`([^`]{20,})`/g)) {
      visualSnippets.push(m[1].trim());
    }
  }

  // Extract fenced block under global negative prompt section
  const negSectionMatch = /##\s*.*负向.*?\n([\s\S]*?)(?=\n##\s|$)/.exec(markdown);
  let globalNegativePrompt = '';
  if (negSectionMatch) {
    const codeMatch = /```(?:\w+)?\n([\s\S]*?)```/.exec(negSectionMatch[1]);
    if (codeMatch) {
      globalNegativePrompt = codeMatch[1].trim();
    }
  }

  // Extract character lock table rows
  const characterLocks: ProjectCharacterLock[] = [];
  const lockSecMatch = /##\s*.*角色外观锁定.*?\n([\s\S]*?)(?=\n##\s|$)/.exec(markdown);
  if (lockSecMatch) {
    for (const line of lockSecMatch[1].split(/\r?\n/)) {
      const cells = splitMarkdownTableRow(line);
      if (cells.length < 3) continue;
      const assetId = stripMdFormatting(cells[0]);
      if (!assetId || assetId === 'Asset ID' || isSeparatorCell(assetId)) continue;
      characterLocks.push({
        assetId,
        displayName: stripMdFormatting(cells[1]),
        promptAnchor: cells[2].trim(),
        avoidNotes: cells[3] ? cells[3].trim() : '',
      });
    }
  }

  return {
    relPath,
    rawMarkdown: markdown,
    visualStyleAnchors: visualSnippets.join(', '),
    globalNegativePrompt,
    characterLocks,
  };
}

function parseTuple3(raw: string): [number, number, number] | null {
  const m = /\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/.exec(
    raw,
  );
  if (!m) return null;
  return [
    Number.parseFloat(m[1]),
    Number.parseFloat(m[2]),
    Number.parseFloat(m[3]),
  ];
}

export function parseCameraNotesMarkdown(markdown: string): BlenderCameraNote[] {
  const cameras: BlenderCameraNote[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const cells = splitMarkdownTableRow(line);
    if (cells.length < 4) continue;
    const name = stripMdFormatting(cells[0]);
    if (
      !name ||
      name.toLowerCase().includes('camera name') ||
      isSeparatorCell(name)
    ) {
      continue;
    }
    const focalMatch = /(\d+(?:\.\d+)?)\s*mm/i.exec(cells[1]);
    const pos = parseTuple3(cells[2]);
    const target = parseTuple3(cells[3]);
    if (!pos || !target) continue;
    const focalLengthMm = focalMatch ? Number.parseFloat(focalMatch[1]) : 35;
    const note = cells[cells.length - 1]
      ? stripMdFormatting(cells[cells.length - 1]).slice(0, 480)
      : '';

    cameras.push({
      name,
      focalLengthMm: Math.min(300, Math.max(8, focalLengthMm)),
      position: blenderToThreeCoords(pos),
      target: blenderToThreeCoords(target),
      note,
      source: 'camera_notes',
    });
  }
  return cameras;
}

function parseShotListMarkdown(markdown: string): DirectorShotItem[] {
  const shots: DirectorShotItem[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const cells = splitMarkdownTableRow(line);
    if (cells.length < 6) continue;
    const id = stripMdFormatting(cells[0]);
    if (
      !id ||
      id.toLowerCase() === 'shot id' ||
      isSeparatorCell(id) ||
      id.includes('待规划')
    ) {
      continue;
    }
    const durationNum = Number.parseFloat(stripMdFormatting(cells[4]));
    const durationSec =
      Number.isFinite(durationNum) && durationNum >= 1 && durationNum <= 60
        ? durationNum
        : 5;
    const charText = stripMdFormatting(cells[2]);
    const characterIds =
      charText && charText !== '—' && charText !== '-'
        ? charText
            .split(/[,，、\s]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    shots.push({
      id,
      sceneId: stripMdFormatting(cells[1]) === '—' ? '' : stripMdFormatting(cells[1]),
      characterIds,
      framingAndMotion:
        stripMdFormatting(cells[3]) === '—' ? '' : stripMdFormatting(cells[3]),
      durationSec,
      summary:
        stripMdFormatting(cells[5]) === '—' ? '' : stripMdFormatting(cells[5]),
      previsStatus: stripMdFormatting(cells[6] ?? 'todo') || 'todo',
      promptStatus: stripMdFormatting(cells[7] ?? 'todo') || 'todo',
      outputStatus: stripMdFormatting(cells[8] ?? 'todo') || 'todo',
      prompt: '',
      negativePrompt: '',
      refRelPaths: [],
      firstFrameRelPath: null,
      lastFrameRelPath: null,
      activeCameraName: null,
    });
  }
  return shots;
}

function mergeShots(
  markdownShots: DirectorShotItem[],
  persistedShots: DirectorShotItem[],
): DirectorShotItem[] {
  const persistedMap = new Map(persistedShots.map((s) => [s.id, s]));
  const result: DirectorShotItem[] = [];
  const seen = new Set<string>();

  for (const md of markdownShots) {
    const saved = persistedMap.get(md.id);
    if (saved) {
      result.push({ ...md, ...saved });
    } else {
      result.push(md);
    }
    seen.add(md.id);
  }

  for (const saved of persistedShots) {
    if (!seen.has(saved.id)) {
      result.push(saved);
    }
  }

  return result;
}

async function scanStandardReferences(
  projectId: string,
  root: string,
  registry: Map<string, RegistryRow>,
): Promise<Record<DirectorAssetCategory, ProjectReferenceEntity[]>> {
  const result: Record<DirectorAssetCategory, ProjectReferenceEntity[]> = {
    characters: [],
    scenes: [],
    props: [],
    factions: [],
    concepts: [],
  };

  const refsRoot = path.join(root, '02_references');
  for (const category of DIRECTOR_ASSET_CATEGORIES) {
    const catDir = path.join(refsRoot, category);
    const ids = await listSubDirs(catDir);
    for (const id of ids) {
      const entityDir = path.join(catDir, id);
      const specAbs = path.join(entityDir, 'spec.md');
      const specContent = await readTextSafe(specAbs);
      const specRelPath = specContent ? toPosixRel(root, specAbs) : null;
      const reg = registry.get(id);
      const allFiles = await walkFiles(entityDir, { maxDepth: 4 });
      const images: ProjectMediaFile[] = [];
      for (const file of allFiles) {
        const ext = path.extname(file).toLowerCase();
        if (!IMAGE_EXTS.has(ext)) continue;
        images.push(await toMediaFile(projectId, root, entityDir, file, 'image'));
      }
      images.sort((a, b) => a.relPath.localeCompare(b.relPath));

      result[category].push({
        id,
        category,
        displayName:
          reg?.displayName || extractTitleFromSpec(specContent, id),
        status: reg?.status || 'approved',
        notes: reg?.notes || '',
        specRelPath,
        specContent,
        heightMeters: extractHeightMeters(specContent),
        promptAnchors: extractPromptAnchors(specContent),
        images,
      });
    }
  }

  return result;
}

async function scanStandardPrevis(
  projectId: string,
  root: string,
  registry: Map<string, RegistryRow>,
): Promise<ProjectPrevisEntry[]> {
  const entries: ProjectPrevisEntry[] = [];
  const previsRoot = path.join(root, '03_previs_3d');
  const scopes: Array<'scenes' | 'shots' | 'assets'> = [
    'scenes',
    'shots',
    'assets',
  ];

  for (const scope of scopes) {
    const scopeDir = path.join(previsRoot, scope);
    const ids = await listSubDirs(scopeDir);
    for (const id of ids) {
      const entryDir = path.join(scopeDir, id);
      const allFiles = await walkFiles(entryDir, {
        skipDirNames: new Set(['textures', '__pycache__']),
        maxDepth: 3,
      });

      const models: ProjectPrevisModel[] = [];
      const renders: ProjectMediaFile[] = [];

      for (const file of allFiles) {
        const ext = path.extname(file).toLowerCase();
        if (MODEL_EXTS.has(ext)) {
          const stat = await fs.stat(file);
          const relPath = toPosixRel(root, file);
          const format = ext.slice(1) as 'glb' | 'gltf' | 'obj' | 'blend';
          models.push({
            relPath,
            name: path.basename(file),
            format,
            sizeBytes: stat.size,
            url: buildProjectFileUrl(projectId, relPath),
          });
        } else if (IMAGE_EXTS.has(ext) || VIDEO_EXTS.has(ext)) {
          const relFromEntry = toPosixRel(entryDir, file);
          if (relFromEntry.startsWith('textures/')) continue;
          const kind = VIDEO_EXTS.has(ext) ? 'video' : 'image';
          renders.push(await toMediaFile(projectId, root, entryDir, file, kind));
        }
      }

      models.sort((a, b) => a.name.localeCompare(b.name));
      renders.sort((a, b) => a.name.localeCompare(b.name));

      const cameraNotesAbs = path.join(entryDir, 'camera_notes.md');
      const cameraNotesText = await readTextSafe(cameraNotesAbs);
      const cameras = cameraNotesText
        ? parseCameraNotesMarkdown(cameraNotesText)
        : [];

      const reg = registry.get(id);
      entries.push({
        id,
        scope,
        displayName: reg?.displayName || id,
        models,
        renders,
        cameraNotesRelPath: cameraNotesText
          ? toPosixRel(root, cameraNotesAbs)
          : null,
        cameras,
      });
    }
  }

  // Also capture top-level model files placed directly inside 03_previs_3d/assets/
  const assetsRoot = path.join(previsRoot, 'assets');
  try {
    const assetEntries = await fs.readdir(assetsRoot, { withFileTypes: true });
    const topModels: ProjectPrevisModel[] = [];
    for (const entry of assetEntries) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!MODEL_EXTS.has(ext)) continue;
      const full = path.join(assetsRoot, entry.name);
      const stat = await fs.stat(full);
      const relPath = toPosixRel(root, full);
      topModels.push({
        relPath,
        name: entry.name,
        format: ext.slice(1) as 'glb' | 'gltf' | 'obj' | 'blend',
        sizeBytes: stat.size,
        url: buildProjectFileUrl(projectId, relPath),
      });
    }
    if (topModels.length > 0) {
      topModels.sort((a, b) => a.name.localeCompare(b.name));
      entries.push({
        id: 'shared_assets',
        scope: 'assets',
        displayName: '通用 3D 简模资产',
        models: topModels,
        renders: [],
        cameraNotesRelPath: null,
        cameras: [],
      });
    }
  } catch {
    // 03_previs_3d/assets/ may not exist
  }

  return entries;
}

async function scanOutputBucket(
  projectId: string,
  root: string,
  bucketDir: string,
): Promise<ProjectMediaFile[]> {
  const files = await walkFiles(bucketDir, { maxDepth: 4 });
  const media: ProjectMediaFile[] = [];
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (IMAGE_EXTS.has(ext)) {
      media.push(await toMediaFile(projectId, root, bucketDir, file, 'image'));
    } else if (VIDEO_EXTS.has(ext)) {
      media.push(await toMediaFile(projectId, root, bucketDir, file, 'video'));
    }
  }
  media.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return media;
}

export async function scanDirectorProject(
  summary: DirectorProjectSummary,
  dataDir?: string,
): Promise<DirectorProjectDetail> {
  const root = summary.rootPath;
  const projectId = summary.id;
  const hasStandard =
    (await pathExists(path.join(root, '02_references'))) ||
    (await pathExists(path.join(root, '01_project')));

  const persisted = await readProjectState(projectId, dataDir);

  if (hasStandard) {
    const [
      projectBrief,
      storyScript,
      registryMd,
      shotListMd,
      styleBibleMd,
    ] = await Promise.all([
      readTextSafe(path.join(root, '01_project', 'project_brief.md')),
      readTextSafe(path.join(root, '01_project', 'story_script.md')),
      readTextSafe(path.join(root, '01_project', 'asset_registry.md')),
      readTextSafe(path.join(root, '01_project', 'shot_list.md')),
      readTextSafe(path.join(root, '04_prompts', 'style_bible.md')),
    ]);

    const registry = parseAssetRegistry(registryMd);
    const styleBible = parseStyleBible(
      styleBibleMd,
      styleBibleMd ? '04_prompts/style_bible.md' : null,
    );
    const references = await scanStandardReferences(projectId, root, registry);
    const previs3d = await scanStandardPrevis(projectId, root, registry);
    const [dailies, selected, edits] = await Promise.all([
      scanOutputBucket(projectId, root, path.join(root, '05_outputs', 'dailies')),
      scanOutputBucket(projectId, root, path.join(root, '05_outputs', 'selected')),
      scanOutputBucket(projectId, root, path.join(root, '05_outputs', 'edits')),
    ]);

    const shots = mergeShots(parseShotListMarkdown(shotListMd), persisted.shots);
    const modelCount = previs3d.reduce((acc, e) => acc + e.models.length, 0);

    return {
      summary,
      layoutMode: 'standard',
      projectBrief,
      storyScript,
      styleBible,
      references,
      previs3d,
      outputs: { dailies, selected, edits },
      shots,
      customCameras: persisted.customCameras,
      stats: {
        characterCount: references.characters.length,
        sceneCount: references.scenes.length,
        modelCount,
        shotCount: shots.length,
        outputCount: dailies.length + selected.length + edits.length,
      },
    };
  }

  // Generic folder fallback
  const files = await walkFiles(root, {
    skipDirNames: IGNORED_TOP_DIRS,
    maxDepth: 5,
  });
  const genericImages: ProjectMediaFile[] = [];
  const genericVideos: ProjectMediaFile[] = [];
  const genericModels: ProjectPrevisModel[] = [];

  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    if (IMAGE_EXTS.has(ext)) {
      genericImages.push(await toMediaFile(projectId, root, root, file, 'image'));
    } else if (VIDEO_EXTS.has(ext)) {
      genericVideos.push(await toMediaFile(projectId, root, root, file, 'video'));
    } else if (MODEL_EXTS.has(ext)) {
      const stat = await fs.stat(file);
      const relPath = toPosixRel(root, file);
      genericModels.push({
        relPath,
        name: path.basename(file),
        format: ext.slice(1) as 'glb' | 'gltf' | 'obj' | 'blend',
        sizeBytes: stat.size,
        url: buildProjectFileUrl(projectId, relPath),
      });
    }
  }

  const references: Record<DirectorAssetCategory, ProjectReferenceEntity[]> = {
    characters: [],
    scenes: [],
    props: [],
    factions: [],
    concepts:
      genericImages.length > 0
        ? [
            {
              id: 'generic_refs',
              category: 'concepts',
              displayName: '项目图片素材',
              status: 'approved',
              notes: '通用目录自动扫描的图片素材',
              specRelPath: null,
              specContent: '',
              heightMeters: null,
              promptAnchors: [],
              images: genericImages,
            },
          ]
        : [],
  };

  const previs3d: ProjectPrevisEntry[] =
    genericModels.length > 0
      ? [
          {
            id: 'generic_models',
            scope: 'assets',
            displayName: '项目 3D 模型',
            models: genericModels,
            renders: [],
            cameraNotesRelPath: null,
            cameras: [],
          },
        ]
      : [];

  return {
    summary,
    layoutMode: 'generic',
    projectBrief: '',
    storyScript: '',
    styleBible: {
      relPath: null,
      rawMarkdown: '',
      visualStyleAnchors: '',
      globalNegativePrompt: '',
      characterLocks: [],
    },
    references,
    previs3d,
    outputs: { dailies: genericVideos, selected: [], edits: [] },
    shots: persisted.shots,
    customCameras: persisted.customCameras,
    stats: {
      characterCount: 0,
      sceneCount: 0,
      modelCount: genericModels.length,
      shotCount: persisted.shots.length,
      outputCount: genericVideos.length,
    },
  };
}

export async function syncShotListMarkdown(
  projectRoot: string,
  shots: DirectorShotItem[],
): Promise<string> {
  const relPath = '01_project/shot_list.md';
  const target = resolveSafeProjectPath(projectRoot, relPath);
  const dir = path.dirname(target);
  await fs.mkdir(dir, { recursive: true });

  const header = [
    '# Shot List — 总分镜表',
    '',
    '> 状态图例：`todo`（未开始） | `wip`（制作中） | `approved`（已定稿） | `archived`（已废弃并移入 `99_archive/`）',
    '',
    '| Shot ID | 场次 Scene | 出场角色 | 景别 / 运镜 | 时长(s) | 画面内容简述 | 3D 预演状态 | 提示词状态 | 成片状态 |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
  ];

  const sanitizeCell = (v: string) =>
    v.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

  const rows =
    shots.length === 0
      ? ['| _待规划_ | — | — | — | — | — | `todo` | `todo` | `todo` |']
      : shots.map((s) => {
          const chars =
            s.characterIds.length > 0 ? s.characterIds.join(', ') : '—';
          return `| \`${sanitizeCell(s.id)}\` | ${s.sceneId ? `\`${sanitizeCell(s.sceneId)}\`` : '—'} | ${sanitizeCell(chars)} | ${s.framingAndMotion ? sanitizeCell(s.framingAndMotion) : '—'} | ${s.durationSec} | ${s.summary ? sanitizeCell(s.summary) : '—'} | \`${sanitizeCell(s.previsStatus || 'todo')}\` | \`${sanitizeCell(s.promptStatus || 'todo')}\` | \`${sanitizeCell(s.outputStatus || 'todo')}\` |`;
        });

  const content = `${[...header, ...rows].join('\n')}\n`;
  const tmpPath = path.join(dir, `.shot_list.${process.pid}.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(tmpPath, content, { encoding: 'utf8', mode: 0o644 });
    await fs.rename(tmpPath, target);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => undefined);
    throw err;
  }
  return relPath;
}
