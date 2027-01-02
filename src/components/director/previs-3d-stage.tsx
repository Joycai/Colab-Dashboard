'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
  Download,
  Grid3X3,
  Loader2,
  Moon,
  Move,
  RotateCw,
  Scaling,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { BlenderCameraNote } from '@/lib/schemas/director';

export interface ActivePrevisModel {
  name: string;
  url: string;
  format: 'glb' | 'gltf' | 'obj';
  sourceRelPath?: string;
}

interface OutlinerItem {
  uuid: string;
  name: string;
  kind: 'model' | 'mannequin' | 'box' | 'standee';
}

interface Previs3DStageProps {
  active?: boolean;
  activeModel: ActivePrevisModel | null;
  cameras: BlenderCameraNote[];
  loadingModel?: boolean;
  standeeRequest?: { nonce: number; label: string; imageUrl: string } | null;
  mannequinRequest?: { nonce: number; label: string; heightMeters: number } | null;
  onSaveCustomCamera: (cam: BlenderCameraNote) => void;
  onSnapshot: (
    dataUrl: string,
    target: 'ref' | 'firstFrame' | 'saveRender',
  ) => Promise<void>;
}

const ASPECT_RATIOS: { id: string; label: string; ratio: number }[] = [
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '2.39:1', label: '2.39:1', ratio: 2.39 },
];

const FOCAL_LENGTHS = [24, 35, 50, 85];

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.LineSegments ||
      child instanceof THREE.Points
    ) {
      child.geometry?.dispose();
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      for (const mat of materials) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        mat.dispose();
      }
    }
    if (child instanceof THREE.DirectionalLight && child.shadow?.map) {
      child.shadow.map.dispose();
    }
  });
}

function createMannequinGroup(name: string, heightMeters: number, colorHex: number): THREE.Group {
  const scale = heightMeters / 1.7;
  const group = new THREE.Group();
  group.name = name;
  group.userData = { directorKind: 'mannequin', directorSelectable: true };

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.6,
    metalness: 0.08,
  });

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.065 * scale, 0.055 * scale, 0.78 * scale, 12);
  const leftLeg = new THREE.Mesh(legGeo, mat);
  leftLeg.position.set(-0.095 * scale, 0.39 * scale, 0);
  const rightLeg = new THREE.Mesh(legGeo, mat);
  rightLeg.position.set(0.095 * scale, 0.39 * scale, 0);

  // Torso
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.145 * scale, 0.34 * scale, 6, 12),
    mat,
  );
  torso.position.set(0, 1.07 * scale, 0);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115 * scale, 16, 16), mat);
  head.position.set(0, 1.56 * scale, 0);

  // Arms
  const armGeo = new THREE.CylinderGeometry(0.045 * scale, 0.04 * scale, 0.56 * scale, 10);
  const leftArm = new THREE.Mesh(armGeo, mat);
  leftArm.position.set(-0.22 * scale, 1.06 * scale, 0);
  const rightArm = new THREE.Mesh(armGeo, mat);
  rightArm.position.set(0.22 * scale, 1.06 * scale, 0);

  // Forward facing indicator cone (+Z front)
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.045 * scale, 0.14 * scale, 8),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e }),
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.56 * scale, 0.15 * scale);

  group.add(leftLeg, rightLeg, torso, head, leftArm, rightArm, nose);
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return group;
}

export function Previs3DStage({
  active = true,
  activeModel,
  cameras,
  loadingModel = false,
  standeeRequest,
  mannequinRequest,
  onSaveCustomCamera,
  onSnapshot,
}: Previs3DStageProps) {
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const objectsRef = useRef<THREE.Object3D[]>([]);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);

  const [outliner, setOutliner] = useState<OutlinerItem[]>([]);
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [lightingMode, setLightingMode] = useState<'day' | 'night'>('night');
  const [focalLength, setFocalLength] = useState<number>(35);
  const [aspectId, setAspectId] = useState<string>('16:9');
  const [showGrid, setShowGrid] = useState(true);
  const [modelError, setModelError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [, setTransformTick] = useState(0);
  const camCounterRef = useRef(1);

  const selectedTransformText = (() => {
    if (!selectedUuid) return null;
    const obj = objectsRef.current.find((o) => o.uuid === selectedUuid);
    if (!obj) return null;
    return {
      x: Number(obj.position.x.toFixed(2)),
      y: Number(obj.position.y.toFixed(2)),
      z: Number(obj.position.z.toFixed(2)),
      ry: Number(THREE.MathUtils.radToDeg(obj.rotation.y).toFixed(0)),
      scale: Number(obj.scale.x.toFixed(2)),
    };
  })();

  const syncOutliner = useCallback(() => {
    setOutliner(
      objectsRef.current.map((obj) => ({
        uuid: obj.uuid,
        name: obj.name || 'Object',
        kind: (obj.userData.directorKind as OutlinerItem['kind']) ?? 'box',
      })),
    );
  }, []);

  const selectObject = useCallback((obj: THREE.Object3D | null) => {
    setSelectedUuid(obj?.uuid ?? null);
    if (transformRef.current) {
      if (obj) {
        transformRef.current.attach(obj);
      } else {
        transformRef.current.detach();
      }
    }
  }, []);

  // Init Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(container.clientWidth, 400);
    const height = Math.max(container.clientHeight, 320);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161d2f);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(39.6, width / height, 0.1, 300);
    camera.setFocalLength(35);
    camera.position.set(4.5, 2.6, 5.5);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 1.0, 0);
    orbit.update();
    orbitRef.current = orbit;

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setMode('translate');
    transform.addEventListener('dragging-changed', (event) => {
      orbit.enabled = !event.value;
    });
    transform.addEventListener('objectChange', () => {
      setTransformTick((n) => (n + 1) % 1_000_000);
    });
    // Three.js r169+: must add transform.getHelper() to the scene
    scene.add(transform.getHelper());
    transformRef.current = transform;

    const grid = new THREE.GridHelper(20, 20, 0x475569, 0x263248);
    scene.add(grid);
    gridRef.current = grid;

    const hemi = new THREE.HemisphereLight(0x94a3b8, 0x1e293b, 0.9);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const key = new THREE.DirectionalLight(0xffd7a8, 1.6);
    key.position.set(6, 10, 6);
    key.castShadow = true;
    scene.add(key);
    keyLightRef.current = key;

    const rim = new THREE.DirectionalLight(0x818cf8, 0.9);
    rim.position.set(-6, 5, -6);
    scene.add(rim);
    rimLightRef.current = rim;

    // Ground plane shadow receiver
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.95,
        metalness: 0.0,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.005;
    ground.receiveShadow = true;
    scene.add(ground);

    const modelRoot = new THREE.Group();
    modelRoot.name = 'LoadedPrevisModel';
    scene.add(modelRoot);
    modelRootRef.current = modelRoot;

    // Click raycast to select objects
    const raycaster = new RaycasterCompat();
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) {
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hit = raycaster.pick(ndcX, ndcY, camera, objectsRef.current);
      selectObject(hit);
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!activeRef.current) return;
      orbit.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Seed one starter mannequin for immediate staging context
    const starter = createMannequinGroup('角色占位_1.65m', 1.65, 0xa78bfa);
    scene.add(starter);
    objectsRef.current = [starter];
    syncOutliner();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      disposeObject3D(scene);
      orbit.dispose();
      transform.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      rendererRef.current = null;
      cameraRef.current = null;
      orbitRef.current = null;
      transformRef.current = null;
      modelRootRef.current = null;
      objectsRef.current = [];
    };
  }, [selectObject, syncOutliner]);

  // Keyboard shortcuts for gizmo modes (W/E/R) when not typing in form controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (typeof document !== 'undefined' && document.querySelector('dialog[open]')) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'w') setGizmoMode('translate');
      else if (key === 'e') setGizmoMode('rotate');
      else if (key === 'r') setGizmoMode('scale');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Lighting mode switch
  useEffect(() => {
    const scene = sceneRef.current;
    const hemi = hemiLightRef.current;
    const key = keyLightRef.current;
    const rim = rimLightRef.current;
    if (!scene || !hemi || !key || !rim) return;

    if (lightingMode === 'day') {
      scene.background = new THREE.Color(0xcbd5e1);
      hemi.color.setHex(0xffffff);
      hemi.groundColor.setHex(0x64748b);
      hemi.intensity = 1.4;
      key.color.setHex(0xfff7ed);
      key.intensity = 2.2;
      rim.color.setHex(0x93c5fd);
      rim.intensity = 0.7;
    } else {
      scene.background = new THREE.Color(0x111827);
      hemi.color.setHex(0x64748b);
      hemi.groundColor.setHex(0x0f172a);
      hemi.intensity = 0.8;
      key.color.setHex(0xfdba74);
      key.intensity = 1.4;
      rim.color.setHex(0x818cf8);
      rim.intensity = 1.1;
    }
  }, [lightingMode]);

  // Focal length update
  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.setFocalLength(focalLength);
    cam.updateProjectionMatrix();
  }, [focalLength]);

  // Transform mode update
  useEffect(() => {
    transformRef.current?.setMode(gizmoMode);
  }, [gizmoMode]);

  // Load active 3D model
  useEffect(() => {
    const modelRoot = modelRootRef.current;
    if (!modelRoot) return;
    setModelError(null);
    while (modelRoot.children.length > 0) {
      const child = modelRoot.children[0];
      disposeObject3D(child);
      modelRoot.remove(child);
    }
    if (!activeModel) return;

    let cancelled = false;
    const fitCameraToObject = (obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 2);
      const cam = cameraRef.current;
      const orbit = orbitRef.current;
      if (cam && orbit) {
        cam.position.set(center.x + maxDim * 0.9, center.y + maxDim * 0.55, center.z + maxDim * 1.1);
        orbit.target.copy(center);
        orbit.update();
      }
    };

    if (activeModel.format === 'obj') {
      const loader = new OBJLoader();
      loader.load(
        activeModel.url,
        (obj) => {
          if (cancelled) {
            disposeObject3D(obj);
            return;
          }
          obj.name = activeModel.name;
          obj.userData = { directorKind: 'model', directorSelectable: true };
          modelRoot.add(obj);
          fitCameraToObject(obj);
        },
        undefined,
        () => {
          if (!cancelled) setModelError(`加载 OBJ 模型失败：${activeModel.name}`);
        },
      );
    } else {
      const loader = new GLTFLoader();
      loader.load(
        activeModel.url,
        (gltf) => {
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          gltf.scene.name = activeModel.name;
          gltf.scene.userData = { directorKind: 'model', directorSelectable: true };
          modelRoot.add(gltf.scene);
          fitCameraToObject(gltf.scene);
        },
        undefined,
        () => {
          if (!cancelled) setModelError(`加载 GLB/GLTF 模型失败：${activeModel.name}`);
        },
      );
    }

    return () => {
      cancelled = true;
    };
  }, [activeModel]);

  // Spawn standee from reference image panel
  useEffect(() => {
    if (!standeeRequest || !sceneRef.current) return;
    let cancelled = false;
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');
    texLoader.load(standeeRequest.imageUrl, (texture) => {
      if (cancelled || !sceneRef.current) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      const img = texture.image as { width?: number; height?: number };
      const ratio = img.width && img.height ? img.width / img.height : 0.75;
      const h = 1.65;
      const w = h * ratio;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent: true }),
      );
      mesh.position.set(0.6, h / 2, 0.2);
      mesh.name = `立牌_${standeeRequest.label.slice(0, 14)}`;
      mesh.userData = { directorKind: 'standee', directorSelectable: true };
      sceneRef.current.add(mesh);
      objectsRef.current = [...objectsRef.current, mesh];
      syncOutliner();
      selectObject(mesh);
    });
    return () => {
      cancelled = true;
    };
  }, [standeeRequest, selectObject, syncOutliner]);

  // Spawn character mannequin from reference panel
  useEffect(() => {
    if (!mannequinRequest || !sceneRef.current) return;
    const mannequin = createMannequinGroup(
      mannequinRequest.label,
      mannequinRequest.heightMeters || 1.65,
      0xc084fc,
    );
    mannequin.position.set(-0.5, 0, 0);
    sceneRef.current.add(mannequin);
    objectsRef.current = [...objectsRef.current, mannequin];
    syncOutliner();
    selectObject(mannequin);
  }, [mannequinRequest, selectObject, syncOutliner]);

  const applyCameraPreset = (camNote: BlenderCameraNote) => {
    const cam = cameraRef.current;
    const orbit = orbitRef.current;
    if (!cam || !orbit) return;
    cam.position.set(camNote.position[0], camNote.position[1], camNote.position[2]);
    orbit.target.set(camNote.target[0], camNote.target[1], camNote.target[2]);
    setFocalLength(Math.round(camNote.focalLengthMm));
    cam.setFocalLength(camNote.focalLengthMm);
    cam.updateProjectionMatrix();
    orbit.update();
  };

  const handleSaveCamera = () => {
    const cam = cameraRef.current;
    const orbit = orbitRef.current;
    if (!cam || !orbit) return;
    const idx = camCounterRef.current;
    camCounterRef.current += 1;
    const name = `cam_custom_${idx}_${Date.now().toString(36).slice(-4)}`;
    onSaveCustomCamera({
      name,
      focalLengthMm: focalLength,
      position: [
        Number(cam.position.x.toFixed(2)),
        Number(cam.position.y.toFixed(2)),
        Number(cam.position.z.toFixed(2)),
      ],
      target: [
        Number(orbit.target.x.toFixed(2)),
        Number(orbit.target.y.toFixed(2)),
        Number(orbit.target.z.toFixed(2)),
      ],
      note: '自定义导演机位',
      source: 'custom',
    });
  };

  const addBoxProp = () => {
    if (!sceneRef.current) return;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.8, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7 }),
    );
    box.position.set(1.0, 0.4, 0);
    box.castShadow = true;
    box.receiveShadow = true;
    box.name = `道具体块_${objectsRef.current.length + 1}`;
    box.userData = { directorKind: 'box', directorSelectable: true };
    sceneRef.current.add(box);
    objectsRef.current = [...objectsRef.current, box];
    syncOutliner();
    selectObject(box);
  };

  const addMannequin = () => {
    if (!sceneRef.current) return;
    const m = createMannequinGroup(
      `人偶_${objectsRef.current.length + 1}`,
      1.65,
      0x94a3b8,
    );
    m.position.set(0.8, 0, 0.5);
    sceneRef.current.add(m);
    objectsRef.current = [...objectsRef.current, m];
    syncOutliner();
    selectObject(m);
  };

  const deleteSelected = () => {
    if (!selectedUuid || !sceneRef.current) return;
    const target = objectsRef.current.find((o) => o.uuid === selectedUuid);
    if (!target) return;
    transformRef.current?.detach();
    disposeObject3D(target);
    sceneRef.current.remove(target);
    objectsRef.current = objectsRef.current.filter((o) => o.uuid !== selectedUuid);
    setSelectedUuid(null);
    syncOutliner();
  };

  const captureFrame = async (target: 'ref' | 'firstFrame' | 'saveRender') => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const grid = gridRef.current;
    const transform = transformRef.current;
    if (!renderer || !scene || !camera) return;

    setCapturing(true);
    const prevGridVis = grid?.visible ?? true;
    const prevGizmoVis = transform?.getHelper().visible ?? true;
    try {
      if (grid) grid.visible = false;
      if (transform) transform.getHelper().visible = false;
      renderer.render(scene, camera);

      const srcCanvas = renderer.domElement;
      const ratioCfg = ASPECT_RATIOS.find((a) => a.id === aspectId) ?? ASPECT_RATIOS[0];
      const srcRatio = srcCanvas.width / srcCanvas.height;
      let cropW = srcCanvas.width;
      let cropH = srcCanvas.height;
      let cropX = 0;
      let cropY = 0;
      if (srcRatio > ratioCfg.ratio) {
        cropW = Math.round(srcCanvas.height * ratioCfg.ratio);
        cropX = Math.round((srcCanvas.width - cropW) / 2);
      } else {
        cropH = Math.round(srcCanvas.width / ratioCfg.ratio);
        cropY = Math.round((srcCanvas.height - cropH) / 2);
      }

      const outCanvas = document.createElement('canvas');
      outCanvas.width = Math.max(320, cropW);
      outCanvas.height = Math.max(180, cropH);
      const ctx = outCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, outCanvas.width, outCanvas.height);
      }
      const dataUrl = outCanvas.toDataURL('image/png');
      await onSnapshot(dataUrl, target);
    } finally {
      if (
        rendererRef.current === renderer &&
        sceneRef.current === scene &&
        cameraRef.current === camera
      ) {
        if (grid) grid.visible = prevGridVis;
        if (transform) transform.getHelper().visible = prevGizmoVis;
        renderer.render(scene, camera);
        setCapturing(false);
      }
    }
  };

  const activeAspect = ASPECT_RATIOS.find((a) => a.id === aspectId) ?? ASPECT_RATIOS[0];

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={addMannequin}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
          >
            <User className="h-3.5 w-3.5" />
            <span>人偶</span>
          </button>
          <button
            type="button"
            onClick={addBoxProp}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
          >
            <Box className="h-3.5 w-3.5" />
            <span>道具盒</span>
          </button>
          <div className="mx-1 h-4 w-px bg-slate-200" />
          {(
            [
              { id: 'translate', icon: Move, label: '移动' },
              { id: 'rotate', icon: RotateCw, label: '旋转' },
              { id: 'scale', icon: Scaling, label: '缩放' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setGizmoMode(item.id)}
                title={item.label}
                className={`rounded-lg p-1.5 transition-colors ${
                  gizmoMode === item.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          {selectedUuid && (
            <button
              type="button"
              onClick={deleteSelected}
              title="删除选中物体"
              className="rounded-lg bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLightingMode((m) => (m === 'day' ? 'night' : 'day'))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
          >
            {lightingMode === 'day' ? (
              <Sun className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-indigo-500" />
            )}
            <span>{lightingMode === 'day' ? '日景' : '夜景'}</span>
          </button>

          <select
            aria-label="镜头焦距"
            value={focalLength}
            onChange={(e) => setFocalLength(Number.parseInt(e.target.value, 10))}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
          >
            {FOCAL_LENGTHS.map((mm) => (
              <option key={mm} value={mm}>
                {mm}mm
              </option>
            ))}
          </select>

          <select
            aria-label="画幅比例"
            value={aspectId}
            onChange={(e) => setAspectId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[11px]"
          >
            {ASPECT_RATIOS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowGrid((s) => !s)}
            className={`rounded-lg p-1.5 ${
              showGrid ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'
            }`}
            title="九宫格构图线"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Viewport */}
      <div className="relative h-[430px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
        <div ref={containerRef} className="h-full w-full" />

        {/* Aspect frame + rule of thirds overlay */}
        {showGrid && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div
              style={{ aspectRatio: String(activeAspect.ratio) }}
              className="relative max-h-full max-w-full border border-white/50 shadow-[0_0_0_9999px_rgba(2,6,23,0.32)]"
            >
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
            </div>
          </div>
        )}

        {(loadingModel || modelError) && (
          <div className="absolute inset-x-4 top-4 flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900/85 px-3 py-2 text-xs text-white backdrop-blur">
            {loadingModel ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                <span>正在调用本地 Blender 转换并加载 3D 场景…</span>
              </>
            ) : (
              <span className="text-rose-300">{modelError}</span>
            )}
          </div>
        )}

        {activeModel && !loadingModel && (
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-900/75 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur">
            {activeModel.name}
          </div>
        )}

        {selectedTransformText && (
          <div className="pointer-events-none absolute right-3 bottom-3 rounded-lg bg-slate-900/75 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur">
            X:{selectedTransformText.x} Y:{selectedTransformText.y} Z:{selectedTransformText.z} · R:{selectedTransformText.ry}°
          </div>
        )}
      </div>

      {/* Cameras & Snapshot actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSaveCamera}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Camera className="h-3 w-3" />
            <span>+ 保存机位</span>
          </button>
          {cameras.map((cam) => (
            <button
              key={`${cam.source}-${cam.name}`}
              type="button"
              onClick={() => applyCameraPreset(cam)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
              title={`${cam.focalLengthMm}mm · ${cam.note}`}
            >
              {cam.name} ({Math.round(cam.focalLengthMm)}mm)
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={capturing}
            onClick={() => void captureFrame('ref')}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Camera className="h-3 w-3" />
            <span>截帧 → 参考图</span>
          </button>
          <button
            type="button"
            disabled={capturing}
            onClick={() => void captureFrame('firstFrame')}
            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50"
          >
            <span>截帧 → H3 首帧</span>
          </button>
          <button
            type="button"
            disabled={capturing}
            onClick={() => void captureFrame('saveRender')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3 w-3" />
            <span>保存到项目 renders/</span>
          </button>
        </div>
      </div>

      {/* Outliner strip */}
      {outliner.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
          <span className="text-[11px] font-medium text-slate-500">场景物体：</span>
          {outliner.map((item) => (
            <button
              key={item.uuid}
              type="button"
              onClick={() => {
                const obj = objectsRef.current.find((o) => o.uuid === item.uuid) ?? null;
                selectObject(obj);
              }}
              className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${
                selectedUuid === item.uuid
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

class RaycasterCompat {
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  pick(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    candidates: THREE.Object3D[],
  ): THREE.Object3D | null {
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, camera);
    const hits = this.raycaster.intersectObjects(candidates, true);
    if (hits.length === 0) return null;
    let node: THREE.Object3D | null = hits[0].object;
    while (node) {
      if (node.userData?.directorSelectable && candidates.includes(node)) {
        return node;
      }
      node = node.parent;
    }
    return null;
  }
}
