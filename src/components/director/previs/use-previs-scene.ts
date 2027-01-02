'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  type ActivePrevisModel,
  type OutlinerItem,
  PREVIS_ASPECT_RATIOS,
  type PrevisTransformReadout,
  RaycasterCompat,
  createMannequinGroup,
  disposeObject3D,
} from '@/components/director/previs/three-helpers';
import type { BlenderCameraNote } from '@/lib/schemas/director';

interface UsePrevisSceneOptions {
  active: boolean;
  activeModel: ActivePrevisModel | null;
  standeeRequest?: { nonce: number; label: string; imageUrl: string } | null;
  mannequinRequest?: {
    nonce: number;
    label: string;
    heightMeters: number;
  } | null;
  onSaveCustomCamera: (cam: BlenderCameraNote) => void;
  onSnapshot: (
    dataUrl: string,
    target: 'ref' | 'firstFrame' | 'saveRender',
  ) => Promise<void>;
}

export function usePrevisScene({
  active,
  activeModel,
  standeeRequest,
  mannequinRequest,
  onSaveCustomCamera,
  onSnapshot,
}: UsePrevisSceneOptions) {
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
  const camCounterRef = useRef(1);

  const [outliner, setOutliner] = useState<OutlinerItem[]>([]);
  const [selectedUuid, setSelectedUuid] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>(
    'translate',
  );
  const [lightingMode, setLightingMode] = useState<'day' | 'night'>('night');
  const [focalLength, setFocalLength] = useState<number>(35);
  const [aspectId, setAspectId] = useState<string>('16:9');
  const [showGrid, setShowGrid] = useState(true);
  const [modelError, setModelError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [, setTransformTick] = useState(0);

  const selectedTransformText: PrevisTransformReadout | null = (() => {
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
      if (obj) transformRef.current.attach(obj);
      else transformRef.current.detach();
    }
  }, []);

  const selectByUuid = useCallback(
    (uuid: string) => {
      const obj = objectsRef.current.find((o) => o.uuid === uuid) ?? null;
      selectObject(obj);
    },
    [selectObject],
  );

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

    const raycaster = new RaycasterCompat();
    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      if (
        Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) >
        5
      ) {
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

    const starter = createMannequinGroup('角色占位_1.65m', 1.65, 0xa78bfa);
    scene.add(starter);
    objectsRef.current = [starter];
    syncOutliner();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      transform.detach();
      scene.remove(transform.getHelper());
      transform.dispose();
      disposeObject3D(scene);
      orbit.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
      rendererRef.current = null;
      cameraRef.current = null;
      orbitRef.current = null;
      transformRef.current = null;
      gridRef.current = null;
      hemiLightRef.current = null;
      keyLightRef.current = null;
      rimLightRef.current = null;
      modelRootRef.current = null;
      objectsRef.current = [];
    };
  }, [selectObject, syncOutliner]);

  // Keyboard shortcuts (W/E/R)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (
        typeof document !== 'undefined' &&
        document.querySelector('dialog[open]')
      ) {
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

  useEffect(() => {
    const cam = cameraRef.current;
    if (!cam) return;
    cam.setFocalLength(focalLength);
  }, [focalLength]);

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
        cam.position.set(
          center.x + maxDim * 0.9,
          center.y + maxDim * 0.55,
          center.z + maxDim * 1.1,
        );
        orbit.target.copy(center);
        orbit.update();
      }
    };

    if (activeModel.format === 'obj') {
      new OBJLoader().load(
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
      new GLTFLoader().load(
        activeModel.url,
        (gltf) => {
          if (cancelled) {
            disposeObject3D(gltf.scene);
            return;
          }
          gltf.scene.name = activeModel.name;
          gltf.scene.userData = {
            directorKind: 'model',
            directorSelectable: true,
          };
          modelRoot.add(gltf.scene);
          fitCameraToObject(gltf.scene);
        },
        undefined,
        () => {
          if (!cancelled)
            setModelError(`加载 GLB/GLTF 模型失败：${activeModel.name}`);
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
        new THREE.MeshBasicMaterial({
          map: texture,
          side: THREE.DoubleSide,
          transparent: true,
        }),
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

  const applyCameraPreset = useCallback((camNote: BlenderCameraNote) => {
    const cam = cameraRef.current;
    const orbit = orbitRef.current;
    if (!cam || !orbit) return;
    cam.position.set(
      camNote.position[0],
      camNote.position[1],
      camNote.position[2],
    );
    orbit.target.set(camNote.target[0], camNote.target[1], camNote.target[2]);
    setFocalLength(Math.round(camNote.focalLengthMm));
    cam.setFocalLength(camNote.focalLengthMm);
    cam.updateProjectionMatrix();
    orbit.update();
  }, []);

  const handleSaveCamera = useCallback(() => {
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
  }, [focalLength, onSaveCustomCamera]);

  const addBoxProp = useCallback(() => {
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
  }, [selectObject, syncOutliner]);

  const addMannequin = useCallback(() => {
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
  }, [selectObject, syncOutliner]);

  const deleteSelected = useCallback(() => {
    if (!selectedUuid || !sceneRef.current) return;
    const target = objectsRef.current.find((o) => o.uuid === selectedUuid);
    if (!target) return;
    transformRef.current?.detach();
    disposeObject3D(target);
    sceneRef.current.remove(target);
    objectsRef.current = objectsRef.current.filter(
      (o) => o.uuid !== selectedUuid,
    );
    setSelectedUuid(null);
    syncOutliner();
  }, [selectedUuid, syncOutliner]);

  const captureFrame = useCallback(
    async (target: 'ref' | 'firstFrame' | 'saveRender') => {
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
        const ratioCfg =
          PREVIS_ASPECT_RATIOS.find((a) => a.id === aspectId) ??
          PREVIS_ASPECT_RATIOS[0];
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
          ctx.drawImage(
            srcCanvas,
            cropX,
            cropY,
            cropW,
            cropH,
            0,
            0,
            outCanvas.width,
            outCanvas.height,
          );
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
    },
    [aspectId, onSnapshot],
  );

  return {
    containerRef,
    outliner,
    selectedUuid,
    selectedTransformText,
    gizmoMode,
    setGizmoMode,
    lightingMode,
    setLightingMode,
    focalLength,
    setFocalLength,
    aspectId,
    setAspectId,
    showGrid,
    setShowGrid,
    modelError,
    capturing,
    selectByUuid,
    applyCameraPreset,
    handleSaveCamera,
    addBoxProp,
    addMannequin,
    deleteSelected,
    captureFrame,
  };
}
