import * as THREE from 'three';
import type { FamilyMember, SafeZone } from '../../types/safecircle';

export interface PickMetadata {
  kind: 'beacon' | 'drone' | 'zone' | 'member';
  id: string;
  title: string;
  subtitle: string;
  statusLabel: string;
  accentColor: string;
}

export interface SentinelBeaconHandle {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  innerRing: THREE.Mesh;
  outerRing: THREE.Mesh;
  beaconTip: THREE.Mesh;
  explodeLayers: Array<{ object: THREE.Object3D; baseY: number; offsetY: number }>;
}

export interface PatrolDroneHandle {
  group: THREE.Group;
  rotors: THREE.Mesh[];
  sensorGlow: THREE.Mesh;
}

/**
 * Continuous height field: flat urban plaza within r <= 34, gently undulating hills beyond.
 */
export function groundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= 34) return 0;
  const blend = THREE.MathUtils.smoothstep(r, 34, 62);
  const hillWave =
    Math.sin(x * 0.048) * Math.cos(z * 0.048) * 3.8 +
    Math.sin((x + z) * 0.028) * 2.1 +
    1.6;
  return Math.max(0, blend * hillWave);
}

/**
 * Projects GPS latitude/longitude offsets around an anchor coordinate onto plaza XZ meters.
 */
export function latLngToSceneXZ(
  lat: number,
  lng: number,
  anchor: { lat: number; lng: number },
  fallbackAngleRad: number,
  fallbackRadius: number
): [number, number] {
  const dLat = (lat - anchor.lat) * 111320;
  const dLng = (lng - anchor.lng) * 111320 * Math.cos((anchor.lat * Math.PI) / 180);
  // Compress real-world meters smoothly into our 34m plaza scale while keeping relative direction
  const distMeters = Math.hypot(dLat, dLng);
  if (distMeters < 1) {
    return [Math.cos(fallbackAngleRad) * fallbackRadius, Math.sin(fallbackAngleRad) * fallbackRadius];
  }
  const scaledDist = THREE.MathUtils.clamp(6.5 + Math.log10(1 + distMeters / 35) * 11.5, 6.5, 29);
  const scale = scaledDist / distMeters;
  return [dLng * scale, -dLat * scale];
}

function createOctagonShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createHitProxy(
  radius: number,
  height: number,
  yCenter: number,
  meta: PickMetadata
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(radius, radius, height, 10);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = yCenter;
  mesh.layers.set(1);
  mesh.userData.pick = meta;
  return mesh;
}

/**
 * 9-part Hero TrustSphere Sentinel Beacon at plaza center (0, 0, 0).
 */
export function createSentinelBeaconGroup(
  isSoftwareGl: boolean,
  brushedRoughness: THREE.CanvasTexture,
  shadowTexture: THREE.CanvasTexture
): SentinelBeaconHandle {
  const group = new THREE.Group();
  group.name = 'SentinelBeacon';

  // Soft contact shadow directly on ground
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(9.2, 9.2),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  group.add(contactShadow);

  // Part 1: Beveled octagonal architectural plinth (matte basalt roughness 0.80)
  const plinthGeo = new THREE.ExtrudeGeometry(createOctagonShape(3.15), {
    depth: 0.6,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.16,
    bevelSegments: 3,
  });
  plinthGeo.rotateX(-Math.PI / 2);
  const basaltMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.8,
    metalness: 0.15,
  });
  const plinth = new THREE.Mesh(plinthGeo, basaltMat);
  plinth.position.y = 0.14;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Part 2: Stepped LatheGeometry brushed titanium collar (metalness 0.9, roughness 0.24)
  const collarPoints = [
    new THREE.Vector2(2.35, 0),
    new THREE.Vector2(2.35, 0.35),
    new THREE.Vector2(1.95, 0.55),
    new THREE.Vector2(1.95, 0.92),
    new THREE.Vector2(1.55, 1.1),
    new THREE.Vector2(1.4, 1.25),
    new THREE.Vector2(0.01, 1.25),
  ];
  const collarGeo = new THREE.LatheGeometry(collarPoints, 32);
  const titaniumMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.24,
    roughnessMap: brushedRoughness,
    anisotropy: 0.8,
    anisotropyRotation: Math.PI / 4,
    clearcoat: 0.2,
  });
  const collar = new THREE.Mesh(collarGeo, titaniumMat);
  collar.position.y = 0.88;
  collar.castShadow = true;
  collar.receiveShadow = true;
  group.add(collar);

  // Part 3: Recessed glowing telemetry ring on plinth edge
  const plinthRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.55, 0.055, 12, 48),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 1.1,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  plinthRing.rotation.x = Math.PI / 2;
  plinthRing.position.y = 0.9;
  group.add(plinthRing);

  // Part 4: 4 Matte Carbon Structural Ribs (contrast roughness 0.74 vs titanium 0.24)
  const ribsGroup = new THREE.Group();
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.74,
    metalness: 0.2,
  });
  const ribGeo = new THREE.BoxGeometry(0.24, 2.75, 0.38);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const rib = new THREE.Mesh(ribGeo, carbonMat);
    rib.position.set(Math.cos(angle) * 1.48, 3.1, Math.sin(angle) * 1.48);
    rib.rotation.y = -angle;
    rib.rotation.z = 0.1;
    rib.castShadow = true;
    ribsGroup.add(rib);
  }
  group.add(ribsGroup);

  // Part 5: Glowing Cyan Telemetry Crystal Core
  const coreMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.95, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.55,
      roughness: 0.16,
      metalness: 0.2,
    })
  );
  coreMesh.position.y = 3.55;
  group.add(coreMesh);

  // Part 6 & 7: Twin Counter-Rotating Gimbal Telemetry Rings
  const gimbalMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.88,
    roughness: 0.22,
  });
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.065, 14, 48), gimbalMat);
  innerRing.position.y = 3.55;
  innerRing.rotation.x = 0.55;
  innerRing.castShadow = true;
  group.add(innerRing);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.07, 14, 56), gimbalMat);
  outerRing.position.y = 3.55;
  outerRing.rotation.y = 0.65;
  outerRing.rotation.x = -0.35;
  outerRing.castShadow = true;
  group.add(outerRing);

  // Part 8: Translucent Optical Shield Dome (depthWrite: false, renderOrder: 6)
  const glassDomeMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.08,
    metalness: 0.0,
    ior: 1.5,
    thickness: 0.45,
    transmission: isSoftwareGl ? 0 : 0.88,
    transparent: true,
    opacity: isSoftwareGl ? 0.32 : 1,
    depthWrite: false,
  });
  const glassDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.15, 32, 22, 0, Math.PI * 2, 0, Math.PI * 0.62),
    glassDomeMat
  );
  glassDome.position.y = 3.05;
  glassDome.renderOrder = 6;
  group.add(glassDome);

  // Part 9: Vertical Antenna Mast & Beacon Tip
  const mastGroup = new THREE.Group();
  mastGroup.position.y = 5.18;
  const mastShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.14, 1.85, 16),
    titaniumMat
  );
  mastShaft.position.y = 0.92;
  mastShaft.castShadow = true;
  mastGroup.add(mastShaft);

  const beaconTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 20, 16),
    new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.7,
      roughness: 0.15,
      metalness: 0.1,
    })
  );
  beaconTip.position.y = 1.92;
  mastGroup.add(beaconTip);
  group.add(mastGroup);

  // Proxy hitbox on Layer 1
  group.add(
    createHitProxy(3.2, 7.2, 3.6, {
      kind: 'beacon',
      id: 'sentinel-core',
      title: 'TrustSphere Sentinel Beacon',
      subtitle: 'Central encrypted telemetry hub syncing family GPS & geofence state.',
      statusLabel: 'Telemetry Hub Online',
      accentColor: '#0EA5E9',
    })
  );

  return {
    group,
    coreMesh,
    innerRing,
    outerRing,
    beaconTip,
    explodeLayers: [
      { object: collar, baseY: 0.88, offsetY: 0.7 },
      { object: ribsGroup, baseY: 0, offsetY: 1.35 },
      { object: coreMesh, baseY: 3.55, offsetY: 2.1 },
      { object: innerRing, baseY: 3.55, offsetY: 2.35 },
      { object: outerRing, baseY: 3.55, offsetY: 2.55 },
      { object: glassDome, baseY: 3.05, offsetY: 3.3 },
      { object: mastGroup, baseY: 5.18, offsetY: 4.15 },
    ],
  };
}

/**
 * 8-part Composite Patrol Relay Drone orbiting above the Sentinel Plaza.
 */
export function createPatrolDroneGroup(): PatrolDroneHandle {
  const group = new THREE.Group();
  group.name = 'PatrolDrone';

  // Beveled central fuselage
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.55, -0.35);
  hullShape.lineTo(0.55, -0.35);
  hullShape.lineTo(0.8, 0);
  hullShape.lineTo(0.55, 0.35);
  hullShape.lineTo(-0.55, 0.35);
  hullShape.lineTo(-0.8, 0);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hullMesh = new THREE.Mesh(
    hullGeo,
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.65,
      roughness: 0.28,
    })
  );
  hullMesh.position.y = 0.12;
  hullMesh.castShadow = true;
  group.add(hullMesh);

  // Ventral optical sensor pod
  const sensorGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 16, 14),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.4,
      roughness: 0.14,
      metalness: 0.2,
    })
  );
  sensorGlow.position.y = -0.18;
  group.add(sensorGlow);

  // Rear navigation fin
  const tailFin = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.28, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.2 })
  );
  tailFin.position.set(-0.62, 0.26, 0);
  group.add(tailFin);

  // 4 Rotor Arms + 4 Spinning Translucent Rotor Discs + Hubs
  const armMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.25 });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    roughness: 0.2,
  });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.85, roughness: 0.2 });

  const rotors: THREE.Mesh[] = [];
  const armOffsets: Array<[number, number]> = [
    [0.85, 0.75],
    [0.85, -0.75],
    [-0.85, 0.75],
    [-0.85, -0.75],
  ];

  for (const [ax, az] of armOffsets) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.15, 8), armMat);
    arm.position.set(ax * 0.52, 0.04, az * 0.52);
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = -Math.atan2(az, ax);
    group.add(arm);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 12), hubMat);
    hub.position.set(ax, 0.1, az);
    group.add(hub);

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.02, 20), rotorMat);
    disc.position.set(ax, 0.2, az);
    disc.renderOrder = 5;
    group.add(disc);
    rotors.push(disc);
  }

  group.add(
    createHitProxy(1.5, 1.1, 0.1, {
      kind: 'drone',
      id: 'patrol-drone',
      title: 'Autonomous Overwatch Relay',
      subtitle: 'Aerial patrol visual representing real-time Safe Zone perimeter sweep.',
      statusLabel: 'Active Sweep',
      accentColor: '#38BDF8',
    })
  );

  return { group, rotors, sensorGlow };
}

const ZONE_CATEGORY_COLORS: Record<SafeZone['category'], number> = {
  home: 0x2563eb,
  college: 0x0284c7,
  school: 0x0d9488,
  office: 0x4f46e5,
  hospital: 0xdc2626,
  custom: 0x0ea5e9,
};

/**
 * Category-authentic Safe Zone architectural landmark + translucent geodesic protective dome.
 */
export function createSafeZoneLandmarkGroup(
  zone: SafeZone,
  index: number,
  total: number,
  anchor: { lat: number; lng: number },
  shadowTexture: THREE.CanvasTexture
): { group: THREE.Group; dome: THREE.Mesh; ring: THREE.Mesh } {
  const group = new THREE.Group();
  const fallbackAngle = (index / Math.max(1, total)) * Math.PI * 2 + 0.35;
  const [px, pz] = latLngToSceneXZ(zone.latitude, zone.longitude, anchor, fallbackAngle, 15.5);
  const py = groundHeightAt(px, pz);
  group.position.set(px, py, pz);

  const colorHex = ZONE_CATEGORY_COLORS[zone.category] ?? 0x0ea5e9;
  const accentCss = `#${colorHex.toString(16).padStart(6, '0')}`;
  const domeRadius = THREE.MathUtils.clamp(zone.radiusMeters / 85, 2.4, 5.4);

  // Soft contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(domeRadius * 2.1, domeRadius * 2.1),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  // Base pad
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.75, 0.24, 20),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78, metalness: 0.15 })
  );
  pad.position.y = 0.12;
  pad.castShadow = true;
  pad.receiveShadow = true;
  group.add(pad);

  // Architectural building silhouette by category
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.65,
    metalness: 0.08,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.38,
    metalness: 0.35,
  });

  if (zone.category === 'hospital') {
    const mainBlock = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.5, 1.4), wallMat);
    mainBlock.position.y = 0.99;
    mainBlock.castShadow = true;
    group.add(mainBlock);

    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.25), roofMat);
    crossH.position.set(0, 1.9, 0);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), roofMat);
    crossV.position.set(0, 1.9, 0);
    group.add(crossH, crossV);
  } else if (zone.category === 'office' || zone.category === 'college') {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.55, 1.35), wallMat);
    tower.position.y = 1.51;
    tower.castShadow = true;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.22, 1.48), roofMat);
    crown.position.y = 2.86;
    group.add(tower, crown);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.15, 1.35), wallMat);
    body.position.y = 0.82;
    body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.28, 0.88, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.82;
    roof.castShadow = true;
    group.add(body, roof);
  }

  // Ground perimeter ring (polygonOffset prevents z-fighting)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(domeRadius - 0.14, domeRadius, 48),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: zone.isEnabled ? 0.78 : 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);

  // Translucent dome shell
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(domeRadius, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      transparent: true,
      opacity: zone.isEnabled ? 0.16 : 0.05,
      roughness: 0.2,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  dome.renderOrder = 4;
  group.add(dome);

  group.add(
    createHitProxy(domeRadius * 0.85, 3.2, 1.6, {
      kind: 'zone',
      id: zone.id,
      title: zone.name,
      subtitle: `${zone.category.toUpperCase()} Safe Zone · Radius ${zone.radiusMeters}m`,
      statusLabel: !zone.isEnabled
        ? 'Paused'
        : zone.lastInsideState === 'inside'
        ? 'Inside Safe Zone'
        : 'Monitoring Perimeter',
      accentColor: accentCss,
    })
  );

  return { group, dome, ring };
}

/**
 * 5-part Family Member Live Beacon Pin.
 */
export function createMemberBeaconGroup(
  member: FamilyMember,
  isSelf: boolean,
  index: number,
  total: number,
  anchor: { lat: number; lng: number },
  shadowTexture: THREE.CanvasTexture
): { group: THREE.Group; crystal: THREE.Mesh } {
  const group = new THREE.Group();
  const fallbackAngle = (index / Math.max(1, total)) * Math.PI * 2 - 0.7;
  const [px, pz] =
    typeof member.latitude === 'number' && typeof member.longitude === 'number'
      ? latLngToSceneXZ(member.latitude, member.longitude, anchor, fallbackAngle, 9.5)
      : [Math.cos(fallbackAngle) * 8.5, Math.sin(fallbackAngle) * 8.5];

  const py = groundHeightAt(px, pz);
  group.position.set(px, py, pz);

  const isSos = member.safetyStatus === 'sos';
  const colorHex = isSos
    ? 0xdc2626
    : isSelf
    ? 0x2563eb
    : member.sharingEnabled
    ? 0x16a34a
    : 0xf59e0b;
  const accentCss = `#${colorHex.toString(16).padStart(6, '0')}`;

  // Contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  // Base disk
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.78, 0.16, 20),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75, metalness: 0.25 })
  );
  base.position.y = 0.08;
  base.castShadow = true;
  group.add(base);

  // Metallic stem
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 1.35, 14),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.88, roughness: 0.22 })
  );
  stem.position.y = 0.82;
  stem.castShadow = true;
  group.add(stem);

  // Status collar
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.055, 10, 24),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.85,
      roughness: 0.3,
    })
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.48;
  group.add(collar);

  // Crystal head capsule
  const crystal = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.45, 8, 16),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: isSos ? 1.65 : 0.9,
      roughness: 0.18,
      metalness: 0.2,
    })
  );
  crystal.position.y = 1.98;
  crystal.castShadow = true;
  group.add(crystal);

  group.add(
    createHitProxy(1.05, 2.7, 1.35, {
      kind: 'member',
      id: member.uid,
      title: `${member.displayName}${isSelf ? ' (You)' : ''}`,
      subtitle: `${member.role === 'admin' ? 'Circle Admin' : 'Family Member'} · ${
        member.sharingEnabled ? 'Live GPS Sharing' : 'Sharing Paused'
      }`,
      statusLabel: isSos
        ? 'SOS Alert Active'
        : member.safetyStatus === 'in_journey'
        ? 'On Safe Journey'
        : 'Safe & Nominal',
      accentColor: accentCss,
    })
  );

  return { group, crystal };
}

/**
 * Journey Telemetry Arc connecting origin to destination across the 3D plaza.
 */
export function createJourneyRouteArc(
  startCoords: { lat: number; lng: number },
  destCoords: { lat: number; lng: number },
  anchor: { lat: number; lng: number }
): THREE.Mesh {
  const [sx, sz] = latLngToSceneXZ(startCoords.lat, startCoords.lng, anchor, -0.5, 8);
  const [dx, dz] = latLngToSceneXZ(destCoords.lat, destCoords.lng, anchor, 2.3, 18);
  const sy = groundHeightAt(sx, sz) + 0.55;
  const dy = groundHeightAt(dx, dz) + 0.55;
  const midX = (sx + dx) * 0.5;
  const midZ = (sz + dz) * 0.5;
  const peakY = Math.max(sy, dy) + 5.2;

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(sx, sy, sz),
    new THREE.Vector3(midX, peakY, midZ),
    new THREE.Vector3(dx, dy, dz),
  ]);
  const geo = new THREE.TubeGeometry(curve, 36, 0.13, 8, false);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.15,
    roughness: 0.25,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 3;
  return mesh;
}

/**
 * Continuous 220m terrain + instanced surrounding city blocks & trees (no bounding walls).
 */
export function createTerrainAndCityEnvironment(
  groundTexture: THREE.CanvasTexture,
  isDark: boolean
): {
  group: THREE.Group;
  groundMat: THREE.MeshStandardMaterial;
  buildingsMesh: THREE.InstancedMesh;
} {
  const group = new THREE.Group();
  group.name = 'CityEnvironment';

  // Continuous terrain mesh deformed gently on perimeter
  const groundGeo = new THREE.PlaneGeometry(220, 220, 96, 96);
  groundGeo.rotateX(-Math.PI / 2);
  const posAttr = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(x, z));
  }
  groundGeo.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({
    map: groundTexture,
    color: isDark ? 0xdbeafe : 0xf1f5f9,
    roughness: 0.88,
    metalness: 0.04,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Subtle central safety perimeter ring on the plaza floor
  const plazaRing = new THREE.Mesh(
    new THREE.RingGeometry(19.8, 20.15, 72),
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.03;
  group.add(plazaRing);

  // Instanced urban blocks outside the 34m central plaza radius
  const buildingCount = 112;
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  const buildingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.25,
  });
  const buildingsMesh = new THREE.InstancedMesh(buildingGeo, buildingMat, buildingCount);
  buildingsMesh.castShadow = true;
  buildingsMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const darkPalette = [0x1e293b, 0x172554, 0x0f172a, 0x1e3a8a, 0x334155];
  const lightPalette = [0x94a3b8, 0xcbd5e1, 0x64748b, 0xbfdbfe, 0xe2e8f0];
  const palette = isDark ? darkPalette : lightPalette;

  for (let i = 0; i < buildingCount; i++) {
    const angle = i * 2.3999632; // Golden angle distribution
    const radius = 36 + Math.sqrt(i / buildingCount) * 58;
    const bx = Math.cos(angle) * radius;
    const bz = Math.sin(angle) * radius;
    const bw = 3.2 + ((i * 17) % 5) * 0.9;
    const bd = 3.2 + ((i * 29) % 5) * 0.9;
    const bh = 4.5 + ((i * 43) % 14) * 1.1;
    const gy = groundHeightAt(bx, bz);

    dummy.position.set(bx, gy + bh * 0.5, bz);
    dummy.rotation.set(0, ((i * 19) % 4) * (Math.PI / 4), 0);
    dummy.scale.set(bw, bh, bd);
    dummy.updateMatrix();
    buildingsMesh.setMatrixAt(i, dummy.matrix);

    colorTmp.setHex(palette[i % palette.length]);
    buildingsMesh.setColorAt(i, colorTmp);
  }
  buildingsMesh.instanceMatrix.needsUpdate = true;
  if (buildingsMesh.instanceColor) buildingsMesh.instanceColor.needsUpdate = true;
  buildingsMesh.computeBoundingSphere();
  group.add(buildingsMesh);

  // Instanced stylized trees (trunks + crowns) along park avenues
  const treeCount = 84;
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.5, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  trunks.castShadow = true;

  const crownGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  crowns.castShadow = true;
  crowns.receiveShadow = true;

  const treeColors = isDark ? [0x065f46, 0x0f766e, 0x15803d] : [0x16a34a, 0x0d9488, 0x22c55e];

  for (let i = 0; i < treeCount; i++) {
    const angle = i * 2.3999632 + 1.1;
    const radius = 23 + Math.sqrt(i / treeCount) * 52;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    const ty = groundHeightAt(tx, tz);
    const scaleVar = 0.85 + ((i * 13) % 30) * 0.01; // ±15% natural variation

    dummy.position.set(tx, ty + 0.75 * scaleVar, tz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.setScalar(scaleVar);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, ty + 2.1 * scaleVar, tz);
    dummy.scale.set(scaleVar, scaleVar * 1.15, scaleVar);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);

    colorTmp.setHex(treeColors[i % treeColors.length]);
    crowns.setColorAt(i, colorTmp);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  group.add(trunks, crowns);

  return { group, groundMat, buildingsMesh };
}
