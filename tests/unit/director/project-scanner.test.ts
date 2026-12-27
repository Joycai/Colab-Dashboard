import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseCameraNotesMarkdown,
  scanDirectorProject,
} from '@/server/director/project-scanner';
import {
  openProjectDirectory,
  resolveSafeProjectPath,
} from '@/server/director/project-store';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })),
  );
});

describe('director project scanner & path confinement', () => {
  it('scans chinese_girl-style layout and strictly excludes archive & inbox', async () => {
    const projectRoot = await makeTempDir('director-proj-');
    const dataDir = await makeTempDir('director-data-');

    await fs.mkdir(path.join(projectRoot, '01_project'), { recursive: true });
    await fs.mkdir(
      path.join(projectRoot, '02_references/characters/char_01_lin_zhiwei/outfits/daily'),
      { recursive: true },
    );
    await fs.mkdir(
      path.join(projectRoot, '03_previs_3d/scenes/scn_02_room/renders'),
      { recursive: true },
    );
    await fs.mkdir(path.join(projectRoot, '03_previs_3d/assets'), {
      recursive: true,
    });
    await fs.mkdir(path.join(projectRoot, '04_prompts'), { recursive: true });
    await fs.mkdir(path.join(projectRoot, '05_outputs/dailies'), { recursive: true });
    await fs.mkdir(
      path.join(projectRoot, '99_archive/rejected/characters/bad_char'),
      { recursive: true },
    );
    await fs.mkdir(path.join(projectRoot, '00_inbox'), { recursive: true });

    await fs.writeFile(
      path.join(projectRoot, '01_project/asset_registry.md'),
      [
        '| Asset ID | 类别 | 中文名 | 状态 | 当前路径 | 关联镜头 | 更新日期 | 备注 |',
        '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
        '| `char_01_lin_zhiwei` | `characters` | 林知微 | `approved` | `02_references/characters/char_01_lin_zhiwei/spec.md` | — | `2026-12-07` | 女主 |',
      ].join('\n'),
    );

    await fs.writeFile(
      path.join(projectRoot, '01_project/shot_list.md'),
      [
        '| Shot ID | 场次 Scene | 出场角色 | 景别 / 运镜 | 时长(s) | 画面内容简述 | 3D 预演状态 | 提示词状态 | 成片状态 |',
        '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
        '| _待规划_ | — | — | — | — | — | `todo` | `todo` | `todo` |',
        '| `sh_001_open` | `scn_02_room` | char_01_lin_zhiwei | 全景 / 缓推 | 6 | 开场镜头 | `wip` | `todo` | `todo` |',
      ].join('\n'),
    );

    await fs.writeFile(
      path.join(projectRoot, '02_references/characters/char_01_lin_zhiwei/spec.md'),
      [
        '# Character Spec — `char_01_lin_zhiwei` (林知微)',
        '- **基础面部与发型锁定词（Base Identity Lock）**：',
        '  `21-year-old Chinese female college student with smoky lavender-gray bob hair and wispy air bangs`',
        '- **估算身高**：`1.65m`',
      ].join('\n'),
    );
    await fs.writeFile(
      path.join(projectRoot, '02_references/characters/char_01_lin_zhiwei/outfits/daily/portrait.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    await fs.writeFile(
      path.join(projectRoot, '03_previs_3d/scenes/scn_02_room/scene.blend'),
      Buffer.from('BLENDER'),
    );
    await fs.writeFile(
      path.join(projectRoot, '03_previs_3d/assets/prop.glb'),
      Buffer.from('glTF'),
    );
    await fs.writeFile(
      path.join(projectRoot, '03_previs_3d/scenes/scn_02_room/renders/hero.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    await fs.writeFile(
      path.join(projectRoot, '03_previs_3d/scenes/scn_02_room/camera_notes.md'),
      [
        '| Camera Name | 焦距 | 机位坐标 `(X, Y, Z)` | 目标点 `(X, Y, Z)` | 光圈 / 对焦 | 说明 |',
        '| :--- | :---: | :--- | :--- | :--- | :--- |',
        '| `cam_01_hero` | `24mm` | `(-0.60, -2.56, 1.48)` | `(0.24, 0.90, 1.16)` | `f/5.6` | 室内主全景 |',
      ].join('\n'),
    );

    await fs.writeFile(
      path.join(projectRoot, '04_prompts/style_bible.md'),
      [
        '## 1. 整体美术',
        '- **画风**：`cinematic live-action modern neo-Chinese xianxia film still`',
        '## 3. 核心角色外观锁定词表',
        '| `char_01_lin_zhiwei` | 林知微 | `lavender-gray bob` | 避免混色 |',
        '## 4. 全局负向提示词',
        '```text',
        '3d clay render, mannequin, watermark',
        '```',
      ].join('\n'),
    );

    await fs.writeFile(
      path.join(projectRoot, '05_outputs/dailies/sh_001.mp4'),
      Buffer.from('fake-mp4'),
    );
    // Polluted items that MUST be excluded
    await fs.writeFile(
      path.join(projectRoot, '99_archive/rejected/characters/bad_char/bad.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    await fs.writeFile(
      path.join(projectRoot, '00_inbox/draft.png'),
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    const summary = await openProjectDirectory(projectRoot, dataDir);
    const detail = await scanDirectorProject(summary, dataDir);

    expect(detail.layoutMode).toBe('standard');
    expect(detail.references.characters).toHaveLength(1);
    expect(detail.references.characters[0].displayName).toBe('林知微');
    expect(detail.references.characters[0].heightMeters).toBe(1.65);
    expect(detail.references.characters[0].promptAnchors).toHaveLength(1);
    expect(detail.references.characters[0].images[0].group).toBe('outfits/daily');

    expect(detail.shots).toHaveLength(1);
    expect(detail.shots[0].id).toBe('sh_001_open');
    expect(detail.shots[0].durationSec).toBe(6);

    expect(detail.styleBible.globalNegativePrompt).toContain('3d clay render');
    expect(detail.styleBible.characterLocks).toHaveLength(1);

    expect(detail.previs3d).toHaveLength(2);
    expect(detail.previs3d[0].models[0].format).toBe('blend');
    expect(detail.previs3d[0].cameras[0].position).toEqual([-0.6, 1.48, 2.56]);
    const sharedAssets = detail.previs3d.find((e) => e.id === 'shared_assets');
    expect(sharedAssets?.models[0].name).toBe('prop.glb');
    expect(detail.outputs.dailies).toHaveLength(1);

    // Ensure archive and inbox never leak into references
    const allRefPaths = Object.values(detail.references)
      .flat()
      .flatMap((e) => e.images.map((i) => i.relPath));
    expect(allRefPaths.some((p) => p.includes('99_archive'))).toBe(false);
    expect(allRefPaths.some((p) => p.includes('00_inbox'))).toBe(false);
  });

  it('converts Blender Z-up camera notes to Three.js Y-up', () => {
    const cams = parseCameraNotesMarkdown(
      '| `cam_a` | `50mm` | `(1, 2, 3)` | `(4, 5, 6)` | `f/2.8` | test |',
    );
    expect(cams).toHaveLength(1);
    expect(cams[0].position).toEqual([1, 3, -2]);
    expect(cams[0].target).toEqual([4, 6, -5]);
    expect(cams[0].focalLengthMm).toBe(50);
  });

  it('rejects path traversal outside project root', () => {
    expect(() =>
      resolveSafeProjectPath('/tmp/my_project', '../outside.txt'),
    ).toThrow();
    expect(() =>
      resolveSafeProjectPath('/tmp/my_project', '/etc/passwd'),
    ).toThrow();
  });
});
