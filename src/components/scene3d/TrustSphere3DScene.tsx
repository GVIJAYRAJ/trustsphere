import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Layers,
  Moon,
  Navigation,
  Radar,
  Shield,
  Sun,
  Sunrise,
  X,
} from 'lucide-react';
import type { FamilyMember, Journey, LanguageCode, SafeZone } from '../../types/safecircle';
import {
  createBrushedMetalRoughnessTexture,
  createGroundPlazaTexture,
  createRadialShadowTexture,
} from './textures';
import {
  createJourneyRouteArc,
  createMemberBeaconGroup,
  createPatrolDroneGroup,
  createSafeZoneLandmarkGroup,
  createSentinelBeaconGroup,
  createTerrainAndCityEnvironment,
  groundHeightAt,
  type PickMetadata,
} from './models';

export interface TrustSphere3DSceneProps {
  language: LanguageCode;
  theme: 'light' | 'dark';
  currentUid: string;
  currentUserName: string;
  currentCoords: { lat: number; lng: number } | null;
  members: FamilyMember[];
  safeZones: SafeZone[];
  activeJourney: Journey | null;
  onBack: () => void;
}

type CameraPresetId = 'overview' | 'sentinel' | 'drone' | 'radar';
type AtmospherePresetId = 'daylight' | 'twilight' | 'night';

const ATMOSPHERE_PRESETS: Record<
  AtmospherePresetId,
  {
    skyHex: number;
    fogDensity: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    keyColor: number;
    keyIntensity: number;
    rimColor: number;
    rimIntensity: number;
    exposure: number;
  }
> = {
  daylight: {
    skyHex: 0xdbeafe,
    fogDensity: 0.0058,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x64748b,
    hemiIntensity: 1.05,
    keyColor: 0xfff5e4,
    keyIntensity: 2.75,
    rimColor: 0x7dd3fc,
    rimIntensity: 0.9,
    exposure: 1.08,
  },
  twilight: {
    skyHex: 0x0f172a,
    fogDensity: 0.0072,
    hemiSky: 0x38bdf8,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.85,
    keyColor: 0xffd7b0,
    keyIntensity: 2.35,
    rimColor: 0x38bdf8,
    rimIntensity: 1.35,
    exposure: 1.12,
  },
  night: {
    skyHex: 0x050a18,
    fogDensity: 0.0085,
    hemiSky: 0x1d4ed8,
    hemiGround: 0x020617,
    hemiIntensity: 0.68,
    keyColor: 0xbfdbfe,
    keyIntensity: 1.85,
    rimColor: 0x0ea5e9,
    rimIntensity: 1.55,
    exposure: 1.15,
  },
};

const STATIC_CAMERA_PRESETS: Record<
  Exclude<CameraPresetId, 'drone'>,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [24, 17, 26], target: [0, 2.2, 0] },
  sentinel: { pos: [8.5, 5.8, 9.5], target: [0, 3.6, 0] },
  radar: { pos: [0.01, 46, 8.5], target: [0, 0, 0] },
};

// Pre-allocated scratch math objects (zero allocations inside render loop)
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _droneLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const glProbe = (probe.getContext('webgl2') ||
    probe.getContext('webgl')) as WebGLRenderingContext | null;
  if (!glProbe) return false;
  const dbg = glProbe.getExtension('WEBGL_debug_renderer_info');
  const rendererName = dbg ? glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
  glProbe.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|Software Rasterizer/i.test(String(rendererName || ''));
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m?.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

export const TrustSphere3DScene: React.FC<TrustSphere3DSceneProps> = ({
  language,
  theme,
  currentUid,
  currentUserName,
  currentCoords,
  members,
  safeZones,
  activeJourney,
  onBack,
}) => {
  const isTa = language === 'ta';
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [atmosphere, setAtmosphere] = useState<AtmospherePresetId>(() =>
    theme === 'dark' ? 'twilight' : 'daylight'
  );
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [showDomes, setShowDomes] = useState<boolean>(true);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [selectedPick, setSelectedPick] = useState<PickMetadata | null>(null);
  const [hoveredTitle, setHoveredTitle] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs synced cleanly for animation loop without remounting WebGL
  const uiStateRef = useRef({
    cameraPreset,
    atmosphere,
    explodeAmount,
    showDomes,
  });
  uiStateRef.current = {
    cameraPreset,
    atmosphere,
    explodeAmount,
    showDomes,
  };

  const cameraTransitionRef = useRef<{
    active: boolean;
    preset: CameraPresetId;
  }>({ active: false, preset: 'overview' });

  const sceneDataRef = useRef({
    currentUid,
    currentUserName,
    currentCoords,
    members,
    safeZones,
    activeJourney,
  });
  sceneDataRef.current = {
    currentUid,
    currentUserName,
    currentCoords,
    members,
    safeZones,
    activeJourney,
  };

  const rebuildDynamicObjectsRef = useRef<(() => void) | null>(null);

  // Keyboard shortcut: 'H' toggles control dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Main Three.js WebGL setup (runs once)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL 3D rendering context could not be initialized in this browser.');
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.replaceChildren(renderer.domElement);

    const initAtm = ATMOSPHERE_PRESETS[uiStateRef.current.atmosphere];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initAtm.skyHex);
    const fog = new THREE.FogExp2(initAtm.skyHex, initAtm.fogDensity);
    scene.fog = fog;

    // Generate RoomEnvironment IBL on every device (material reflections need non-black environment)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 280);
    camera.position.set(...STATIC_CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 4.5;
    controls.maxDistance = 82;
    controls.target.set(...STATIC_CAMERA_PRESETS.overview.target);
    controls.update();

    const cancelPresetTransition = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', cancelPresetTransition);

    // Three-point lighting rig
    const hemiLight = new THREE.HemisphereLight(
      initAtm.hemiSky,
      initAtm.hemiGround,
      initAtm.hemiIntensity
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initAtm.keyColor, initAtm.keyIntensity);
    keyLight.position.set(28, 42, 22);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 4;
      keyLight.shadow.camera.far = 115;
      keyLight.shadow.camera.left = -42;
      keyLight.shadow.camera.right = 42;
      keyLight.shadow.camera.top = 42;
      keyLight.shadow.camera.bottom = -42;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(initAtm.rimColor, initAtm.rimIntensity);
    rimLight.position.set(-26, 20, -24);
    scene.add(rimLight);

    let rectFillLight: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      rectFillLight = new THREE.RectAreaLight(0x38bdf8, 2.2, 8, 8);
      rectFillLight.position.set(0, 12, 0);
      rectFillLight.lookAt(0, 0, 0);
      scene.add(rectFillLight);
    }

    // Procedural Textures
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const isDarkInitially = uiStateRef.current.atmosphere !== 'daylight';
    const groundTexture = createGroundPlazaTexture(maxAniso, isDarkInitially);
    const shadowTexture = createRadialShadowTexture();
    const brushedTexture = createBrushedMetalRoughnessTexture();

    // Terrain & City Surroundings
    const envBuild = createTerrainAndCityEnvironment(groundTexture, isDarkInitially);
    scene.add(envBuild.group);

    // Hero Sentinel Beacon
    const sentinel = createSentinelBeaconGroup(isSoftwareGl, brushedTexture, shadowTexture);
    scene.add(sentinel.group);

    // Autonomous Patrol Drone
    const drone = createPatrolDroneGroup();
    drone.group.position.set(11, 9.5, 0);
    scene.add(drone.group);

    // Dynamic Layer Group for Safe Zones, Family Beacons & Active Journey Arc
    const dynamicGroup = new THREE.Group();
    dynamicGroup.name = 'DynamicSafetyData';
    scene.add(dynamicGroup);

    const zoneMeshes: Array<{ dome: THREE.Mesh; ring: THREE.Mesh }> = [];
    const memberCrystals: Array<{ mesh: THREE.Mesh; phase: number; isSos: boolean }> = [];

    const rebuildDynamicObjects = () => {
      while (dynamicGroup.children.length > 0) {
        const child = dynamicGroup.children[0];
        dynamicGroup.remove(child);
        disposeObjectSubtree(child);
      }
      zoneMeshes.length = 0;
      memberCrystals.length = 0;

      const data = sceneDataRef.current;
      const anchor =
        data.currentCoords ||
        (data.safeZones[0]
          ? { lat: data.safeZones[0].latitude, lng: data.safeZones[0].longitude }
          : { lat: 13.0827, lng: 80.2707 });

      // Safe Zones
      data.safeZones.forEach((zone, idx) => {
        const built = createSafeZoneLandmarkGroup(
          zone,
          idx,
          data.safeZones.length,
          anchor,
          shadowTexture
        );
        built.dome.visible = uiStateRef.current.showDomes;
        dynamicGroup.add(built.group);
        zoneMeshes.push({ dome: built.dome, ring: built.ring });
      });

      // Family Member Beacons (include self synthetic entry if user GPS exists and not in list)
      const list = [...data.members];
      if (data.currentCoords && !list.some((m) => m.uid === data.currentUid)) {
        list.unshift({
          uid: data.currentUid,
          groupId: '',
          displayName: data.currentUserName,
          role: 'admin',
          sharingEnabled: true,
          sharingDuration: 'manual',
          latitude: data.currentCoords.lat,
          longitude: data.currentCoords.lng,
          safetyStatus: 'safe',
          joinedAt: null as any,
          updatedAt: null as any,
        });
      }

      list.forEach((member, idx) => {
        const built = createMemberBeaconGroup(
          member,
          member.uid === data.currentUid,
          idx,
          list.length,
          anchor,
          shadowTexture
        );
        dynamicGroup.add(built.group);
        memberCrystals.push({
          mesh: built.crystal,
          phase: idx * 1.15,
          isSos: member.safetyStatus === 'sos',
        });
      });

      // Journey Telemetry Arc
      if (
        data.activeJourney &&
        typeof data.activeJourney.startLat === 'number' &&
        typeof data.activeJourney.startLng === 'number' &&
        typeof data.activeJourney.destLat === 'number' &&
        typeof data.activeJourney.destLng === 'number'
      ) {
        const arc = createJourneyRouteArc(
          { lat: data.activeJourney.startLat, lng: data.activeJourney.startLng },
          { lat: data.activeJourney.destLat, lng: data.activeJourney.destLng },
          anchor
        );
        dynamicGroup.add(arc);
      }
    };

    rebuildDynamicObjectsRef.current = rebuildDynamicObjects;
    rebuildDynamicObjects();

    // Raycasting setup (Layer 1 hitboxes only)
    _raycaster.layers.set(1);
    let lastHoverCheck = 0;
    let lastHoveredId: string | null = null;

    const pickAtPointer = (clientX: number, clientY: number): PickMetadata | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(scene.children, true);
      if (hits.length === 0) return null;
      return (hits[0].object.userData?.pick as PickMetadata) || null;
    };

    let pointerDownPos: { x: number; y: number } | null = null;

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      const meta = pickAtPointer(e.clientX, e.clientY);
      const nextId = meta?.id ?? null;
      if (nextId !== lastHoveredId) {
        lastHoveredId = nextId;
        setHoveredTitle(meta?.title ?? null);
        renderer.domElement.style.cursor = meta ? 'pointer' : 'grab';
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDownPos) return;
      const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (moveDist > 6) return; // Ignore drag-orbit releases
      const meta = pickAtPointer(e.clientX, e.clientY);
      setSelectedPick(meta);
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize handling
    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Software WebGL GPU pacing helper
    const gl = renderer.getContext() as WebGL2RenderingContext;
    let disposed = false;
    let rafId = 0;
    let fenceTimerId = 0;
    const afterDraw = (next: () => void) => {
      if (!isSoftwareGl || !gl.fenceSync) {
        rafId = requestAnimationFrame(next);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        fenceTimerId = window.setTimeout(next, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const s = gl.clientWaitSync(sync, 0, 0);
        if (s === gl.ALREADY_SIGNALED || s === gl.CONDITION_SATISFIED) {
          gl.deleteSync(sync);
          fenceTimerId = window.setTimeout(next, 80);
        } else {
          fenceTimerId = window.setTimeout(poll, 16);
        }
      };
      fenceTimerId = window.setTimeout(poll, 16);
    };

    // Animation state (pre-allocated scalars)
    let prevTime = performance.now();
    let elapsed = 0;
    let explodeCurrent = uiStateRef.current.explodeAmount;
    const currentSky = new THREE.Color(initAtm.skyHex);
    const targetSky = new THREE.Color(initAtm.skyHex);

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;
      elapsed += dt;

      const ui = uiStateRef.current;

      // 1. Sentinel Beacon idle gimbal & core telemetry animation
      sentinel.coreMesh.rotation.y += dt * 0.85;
      sentinel.innerRing.rotation.z += dt * 0.72;
      sentinel.outerRing.rotation.x += dt * 0.45;
      sentinel.outerRing.rotation.y -= dt * 0.38;

      // Damped Explode / Layer Inspection
      explodeCurrent = THREE.MathUtils.damp(explodeCurrent, ui.explodeAmount, 7.5, dt);
      for (const layer of sentinel.explodeLayers) {
        layer.object.position.y = layer.baseY + layer.offsetY * explodeCurrent;
      }

      // 2. Patrol Drone orbit & banking
      const orbitAngle = elapsed * 0.36;
      const droneX = Math.cos(orbitAngle) * 12.5;
      const droneZ = Math.sin(orbitAngle) * 12.5;
      const droneY = groundHeightAt(droneX, droneZ) + 9.2 + Math.sin(elapsed * 1.9) * 0.42;
      drone.group.position.set(droneX, droneY, droneZ);
      _droneLook.set(
        Math.cos(orbitAngle + 0.14) * 12.5,
        droneY,
        Math.sin(orbitAngle + 0.14) * 12.5
      );
      drone.group.lookAt(_droneLook);
      for (const r of drone.rotors) {
        r.rotation.y += dt * 24;
      }

      // 3. Family Member Crystals gentle bob
      for (const mc of memberCrystals) {
        mc.mesh.position.y = 1.98 + Math.sin(elapsed * 2.1 + mc.phase) * (mc.isSos ? 0.18 : 0.08);
        mc.mesh.rotation.y += dt * (mc.isSos ? 2.4 : 0.9);
      }

      // 4. Safe Zone Dome visibility toggle
      for (const zm of zoneMeshes) {
        zm.dome.visible = ui.showDomes;
      }

      // 5. Atmosphere preset smooth interpolation
      const atm = ATMOSPHERE_PRESETS[ui.atmosphere];
      targetSky.setHex(atm.skyHex);
      currentSky.lerp(targetSky, Math.min(1, dt * 4.2));
      (scene.background as THREE.Color).copy(currentSky);
      fog.color.copy(currentSky);
      fog.density = THREE.MathUtils.damp(fog.density, atm.fogDensity, 4.2, dt);
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, atm.hemiIntensity, 4.2, dt);
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, atm.keyIntensity, 4.2, dt);
      rimLight.intensity = THREE.MathUtils.damp(rimLight.intensity, atm.rimIntensity, 4.2, dt);
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        atm.exposure,
        4.2,
        dt
      );

      // 6. Camera Preset smooth damped transition (never fights user drag)
      if (cameraTransitionRef.current.active) {
        const presetId = cameraTransitionRef.current.preset;
        if (presetId === 'drone') {
          _targetPos.set(
            droneX - Math.cos(orbitAngle) * 5.2,
            droneY + 2.6,
            droneZ - Math.sin(orbitAngle) * 5.2
          );
          _targetLook.set(droneX, droneY, droneZ);
        } else {
          const p = STATIC_CAMERA_PRESETS[presetId];
          _targetPos.set(p.pos[0], p.pos[1], p.pos[2]);
          _targetLook.set(p.target[0], p.target[1], p.target[2]);
        }

        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 5.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 5.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 5.5, dt);

        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 5.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 5.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 5.5, dt);

        if (
          presetId !== 'drone' &&
          camera.position.distanceTo(_targetPos) < 0.08 &&
          controls.target.distanceTo(_targetLook) < 0.08
        ) {
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    if (isSoftwareGl) {
      tick();
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(fenceTimerId);
      rebuildDynamicObjectsRef.current = null;
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', cancelPresetTransition);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeObjectSubtree(scene);
      groundTexture.dispose();
      shadowTexture.dispose();
      brushedTexture.dispose();
      envTarget.dispose();
      renderer.dispose();
      container.replaceChildren();
    };
  }, []);

  // Refresh dynamic markers/zones/journey whenever live data changes
  useEffect(() => {
    rebuildDynamicObjectsRef.current?.();
  }, [currentUid, currentUserName, currentCoords, members, safeZones, activeJourney]);

  const handleSelectCameraPreset = (preset: CameraPresetId) => {
    setCameraPreset(preset);
    cameraTransitionRef.current = { active: true, preset };
  };

  const liveMembersCount = useMemo(
    () => members.filter((m) => m.sharingEnabled).length,
    [members]
  );

  if (webglError) {
    return (
      <div className="relative w-full h-full bg-[#060B1E] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <Shield className="w-10 h-10 text-[#0EA5E9]" />
        <h2 className="font-display text-lg font-bold">3D Safety Twin Unavailable</h2>
        <p className="text-sm text-slate-300 max-w-md">{webglError}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {isTa ? 'வரைபடத்திற்குத் திரும்பு' : 'Back to App'}
        </button>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#050A18]">
      {/* Dedicated WebGL Mount (isolated from all sibling HUD overlays) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Top-Left Navigation & Telemetry Title */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl bg-slate-950/90 border border-sky-900/60 px-3 py-2 text-white shadow-lg">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isTa ? 'திரும்பு' : 'Back'}</span>
          </button>
          <div className="h-5 w-px bg-slate-800" />
          <div className="pr-1">
            <h1 className="font-display text-xs sm:text-sm font-bold tracking-tight text-white">
              {isTa ? 'TrustSphere 3D பாதுகாப்பு இரட்டை' : 'TrustSphere 3D Safety Twin'}
            </h1>
            <p className="text-[11px] text-slate-300 tabular-nums">
              {liveMembersCount} {isTa ? 'நேரடி நபர்கள்' : 'live pins'} · {safeZones.length}{' '}
              {isTa ? 'மண்டலங்கள்' : 'safe zones'}
              {activeJourney ? ` · ${isTa ? 'பயணம் இயக்கம்' : 'Journey Active'}` : ''}
            </p>
          </div>
        </div>

        {/* Non-blocking hover/selected readout chip at top-right */}
        {(selectedPick || hoveredTitle) && (
          <div className="pointer-events-auto max-w-xs rounded-xl bg-slate-950/90 border border-sky-900/60 px-3.5 py-2.5 text-white shadow-lg">
            {selectedPick ? (
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      className="inline-block text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: selectedPick.accentColor }}
                    >
                      {selectedPick.statusLabel}
                    </span>
                    <p className="text-xs font-bold text-white truncate">{selectedPick.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPick(null)}
                    className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close inspection card"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">{selectedPick.subtitle}</p>
              </div>
            ) : (
              <p className="text-xs font-medium text-sky-300">
                {hoveredTitle} · <span className="text-slate-400">Click to inspect</span>
              </p>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Dock (single unified dock, zero sidebars) */}
      <div
        className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 w-[min(940px,94vw)] transition-transform duration-200 ${
          dockCollapsed ? 'bottom-3 translate-y-[calc(100%-36px)]' : 'bottom-5 translate-y-0'
        }`}
      >
        {/* Dock Toggle Tab */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-xl bg-slate-950/92 border border-b-0 border-sky-900/60 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer"
            title="Toggle Controls (H)"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5 text-[#0EA5E9]" />
                <span>{isTa ? 'கட்டுப்பாடுகளைக் காட்டு (H)' : 'Show Controls (H)'}</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5 text-[#0EA5E9]" />
                <span>{isTa ? 'கட்டுப்பாடுகளை மறை (H)' : 'Hide Controls (H)'}</span>
              </>
            )}
          </button>
        </div>

        {/* Dock Body */}
        <div className="pointer-events-auto rounded-2xl bg-slate-950/92 border border-sky-900/60 px-4 py-3 text-white shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Camera Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400 mr-1">
                {isTa ? 'கேமரா:' : 'View:'}
              </span>
              {(
                [
                  { id: 'overview', label: 'Overview', icon: <Navigation className="w-3.5 h-3.5" /> },
                  { id: 'sentinel', label: 'Sentinel', icon: <Shield className="w-3.5 h-3.5" /> },
                  { id: 'drone', label: 'Drone', icon: <Layers className="w-3.5 h-3.5" /> },
                  { id: 'radar', label: 'Radar', icon: <Radar className="w-3.5 h-3.5" /> },
                ] as const
              ).map((cam) => {
                const active = cameraPreset === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => handleSelectCameraPreset(cam.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {cam.icon}
                    <span>{cam.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Atmosphere Presets */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-400 mr-1">
                {isTa ? 'நேரம்:' : 'Sky:'}
              </span>
              {(
                [
                  { id: 'daylight', label: 'Day', icon: <Sun className="w-3.5 h-3.5" /> },
                  { id: 'twilight', label: 'Twilight', icon: <Sunrise className="w-3.5 h-3.5" /> },
                  { id: 'night', label: 'Night', icon: <Moon className="w-3.5 h-3.5" /> },
                ] as const
              ).map((atmOpt) => {
                const active = atmosphere === atmOpt.id;
                return (
                  <button
                    key={atmOpt.id}
                    type="button"
                    onClick={() => setAtmosphere(atmOpt.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0EA5E9] text-white'
                        : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {atmOpt.icon}
                    <span>{atmOpt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Beacon Layer Explode & Dome Visibility */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
                  {isTa ? 'அடுக்கு:' : 'Inspect:'}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={explodeAmount}
                  onChange={(e) => setExplodeAmount(Number(e.target.value))}
                  aria-label="Inspect Sentinel Beacon layers"
                  className="w-24 accent-[#0EA5E9] cursor-pointer"
                />
                <span className="text-[11px] font-mono tabular-nums text-sky-300 w-9">
                  {Math.round(explodeAmount * 100)}%
                </span>
              </label>

              <button
                type="button"
                onClick={() => setShowDomes((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  showDomes
                    ? 'bg-slate-800 text-sky-300 border border-sky-700/60'
                    : 'bg-slate-900 text-slate-400 border border-slate-800'
                }`}
              >
                {showDomes ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{isTa ? 'மண்டலங்கள்' : 'Domes'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
