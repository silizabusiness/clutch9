import * as THREE from "three";
import type { ArenaNode, GameMode, MatchSnapshot, PlayerArenaState } from "../engine/types";

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface NodeMeshRig {
  group: THREE.Group;
  chassis: THREE.Mesh;
  bevelRing: THREE.Mesh;
  cavity: THREE.Mesh;
  core: THREE.Mesh;
  decoyPrism: THREE.Mesh;
  ring: THREE.Mesh;
  halo: THREE.Mesh;
  shockwave: THREE.Mesh;
  hitPlane: THREE.Mesh;
  basePos: THREE.Vector3;
  playerId: 1 | 2;
  nodeIndex: number;
  lastFeedback: ArenaNode["hitFeedback"];
}

export interface ProjectedNodeLabel {
  playerId: 1 | 2;
  nodeIndex: number;
  x: number;
  y: number;
  visible: boolean;
  kind: ArenaNode["kind"];
  clutchOrder: number;
  surgeFromRival: boolean;
  hitFeedback: ArenaNode["hitFeedback"];
}

export class Arena3DRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private rigs: NodeMeshRig[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private laserBeams: THREE.Mesh[] = [];
  private sparks: SparkParticle[] = [];
  private sparkGeo: THREE.OctahedronGeometry;
  private particles: THREE.Points | null = null;
  private currentMode: GameMode | null = null;
  private clockTime = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a12);
    this.scene.fog = new THREE.FogExp2(0x060a12, 0.032);
    this.sparkGeo = new THREE.OctahedronGeometry(0.065, 0);

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 100);
    this.camera.position.set(0, 0.42, 9.8);
    this.camera.lookAt(0, 0, 0);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        alpha: false,
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.28;
      this.renderer.domElement.className = "arena-canvas";
      container.appendChild(this.renderer.domElement);
    } catch {
      this.renderer = null;
    }

    this.buildEnvironment();
    this.rebuildRigs("solo");
  }

  private buildEnvironment(): void {
    // Rich studio 3-point lighting so dark brushed titanium catches crisp metallic bevels
    const hemi = new THREE.HemisphereLight(0x6ecbff, 0x0a101c, 1.15);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xc8ecff, 2.4);
    keyLight.position.set(4.5, 8.5, 9.5);
    this.scene.add(keyLight);

    const cyanRim = new THREE.DirectionalLight(0x00aeef, 2.2);
    cyanRim.position.set(-7, 2.5, 6);
    this.scene.add(cyanRim);

    const bottomFill = new THREE.PointLight(0x00aeef, 2.6, 26);
    bottomFill.position.set(0, -2.6, 3.2);
    this.scene.add(bottomFill);

    const backHalo = new THREE.PointLight(0x00aeef, 3.2, 24);
    backHalo.position.set(0, 0.5, -4.5);
    this.scene.add(backHalo);

    // Sculpted obsidian-titanium tactical stage floor with perspective grid
    const floorGeo = new THREE.PlaneGeometry(36, 26);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x09101c,
      metalness: 0.78,
      roughness: 0.34,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -3.25, -4);
    this.scene.add(floor);

    const grid = new THREE.GridHelper(34, 34, 0x00aeef, 0x16263c);
    grid.position.set(0, -3.23, -4);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.42;
    this.scene.add(grid);

    // Soft electric cyan horizon rim glow strip in the distance
    const horizonGeo = new THREE.PlaneGeometry(26, 0.14);
    const horizonMat = new THREE.MeshBasicMaterial({
      color: 0x00aeef,
      transparent: true,
      opacity: 0.55,
    });
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.position.set(0, -3.1, -11.5);
    this.scene.add(horizon);

    const horizonGlowGeo = new THREE.PlaneGeometry(28, 2.6);
    const horizonGlowMat = new THREE.MeshBasicMaterial({
      color: 0x0077cc,
      transparent: true,
      opacity: 0.12,
    });
    const horizonGlow = new THREE.Mesh(horizonGlowGeo, horizonGlowMat);
    horizonGlow.position.set(0, -2.0, -11.8);
    this.scene.add(horizonGlow);

    // Subtle brushed-titanium stage framing pylons (left & right)
    const pylonGeo = new THREE.BoxGeometry(0.28, 6.8, 0.45);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x1b2638,
      metalness: 0.85,
      roughness: 0.28,
    });
    const stripGeo = new THREE.BoxGeometry(0.05, 6.2, 0.08);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x00aeef, transparent: true, opacity: 0.65 });

    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(pylonGeo, pylonMat);
      pylon.position.set(side * 7.8, 0.1, -2.4);
      pylon.rotation.y = -side * 0.24;
      this.scene.add(pylon);

      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(side * 7.62, 0.1, -2.15);
      strip.rotation.y = -side * 0.24;
      this.scene.add(strip);
    }

    // Floating ambient optical dust
    const count = 110;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1 * 18 - 9;
      positions[i * 3 + 1] = (((Math.sin(i * 78.233) * 43758.5453) % 1) + 1) % 1 * 9 - 3.5;
      positions[i * 3 + 2] = -((((Math.sin(i * 39.425) * 43758.5453) % 1) + 1) % 1) * 9 - 1.5;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x45dcff,
      size: 0.06,
      transparent: true,
      opacity: 0.48,
    });
    this.particles = new THREE.Points(pGeo, pMat);
    this.scene.add(this.particles);
  }

  private clearRigs(): void {
    for (const r of this.rigs) {
      this.scene.remove(r.group);
    }
    for (const b of this.laserBeams) {
      this.scene.remove(b);
    }
    for (const s of this.sparks) {
      this.scene.remove(s.mesh);
    }
    this.rigs = [];
    this.hitMeshes = [];
    this.laserBeams = [];
    this.sparks = [];
  }

  private spawnSparks(origin: THREE.Vector3, colorHex: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(origin);
      mesh.position.z += 0.35;
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 1.9 + Math.random() * 2.3;
      const vel = new THREE.Vector3(
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.6 + Math.random() * 1.4,
      );
      this.scene.add(mesh);
      this.sparks.push({ mesh, vel, life: 0, maxLife: 0.34 + Math.random() * 0.16 });
    }
  }

  private rebuildRigs(mode: GameMode): void {
    if (this.currentMode === mode) return;
    this.clearRigs();
    this.currentMode = mode;

    // Sculpted brushed-titanium hexagonal hardware chassis
    const chassisGeo = new THREE.CylinderGeometry(0.74, 0.80, 0.24, 6);
    chassisGeo.rotateX(Math.PI / 2);
    const bevelRingGeo = new THREE.RingGeometry(0.67, 0.74, 6);
    const cavityGeo = new THREE.CylinderGeometry(0.56, 0.58, 0.18, 6);
    cavityGeo.rotateX(Math.PI / 2);
    const coreGeo = new THREE.CylinderGeometry(0.41, 0.45, 0.24, 6);
    coreGeo.rotateX(Math.PI / 2);
    const decoyGeo = new THREE.OctahedronGeometry(0.46, 0);
    const ringGeo = new THREE.RingGeometry(0.51, 0.59, 6);
    const haloGeo = new THREE.RingGeometry(0.64, 0.88, 24);
    const shockGeo = new THREE.RingGeometry(0.56, 0.68, 24);
    const hitGeo = new THREE.PlaneGeometry(1.52, 1.52);
    const beamGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 8);

    const createGrid = (playerId: 1 | 2, offsetX: number, scale: number, spacing: number) => {
      for (let i = 0; i < 9; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = offsetX + (col - 1) * spacing;
        const y = (1 - row) * spacing + 0.02;
        const z = -Math.abs(col - 1) * 0.24;

        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.scale.setScalar(scale);

        const chassisMat = new THREE.MeshStandardMaterial({
          color: 0x243145,
          metalness: 0.82,
          roughness: 0.26,
          emissive: 0x0a1829,
          emissiveIntensity: 0.75,
        });
        const chassis = new THREE.Mesh(chassisGeo, chassisMat);
        group.add(chassis);

        const bevelRingMat = new THREE.MeshBasicMaterial({
          color: 0x1e5678,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        });
        const bevelRing = new THREE.Mesh(bevelRingGeo, bevelRingMat);
        bevelRing.position.z = 0.13;
        group.add(bevelRing);

        const cavityMat = new THREE.MeshStandardMaterial({
          color: 0x0a1220,
          metalness: 0.65,
          roughness: 0.22,
        });
        const cavity = new THREE.Mesh(cavityGeo, cavityMat);
        cavity.position.z = 0.05;
        group.add(cavity);

        const coreMat = new THREE.MeshStandardMaterial({
          color: 0x102236,
          metalness: 0.45,
          roughness: 0.18,
          emissive: 0x00aeef,
          emissiveIntensity: 0.24,
          transparent: true,
          opacity: 0.94,
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.z = 0.11;
        group.add(core);

        const decoyMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          metalness: 0.35,
          roughness: 0.16,
          emissive: 0xff8c00,
          emissiveIntensity: 1.65,
          transparent: true,
          opacity: 0.96,
        });
        const decoyPrism = new THREE.Mesh(decoyGeo, decoyMat);
        decoyPrism.position.z = 0.34;
        decoyPrism.visible = false;
        group.add(decoyPrism);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x00aeef,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.z = 0.26;
        group.add(ring);

        const haloMat = new THREE.MeshBasicMaterial({
          color: 0x00aeef,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.z = 0.14;
        group.add(halo);

        const shockMat = new THREE.MeshBasicMaterial({
          color: 0x38d4ff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        });
        const shockwave = new THREE.Mesh(shockGeo, shockMat);
        shockwave.position.z = 0.29;
        group.add(shockwave);

        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitPlane = new THREE.Mesh(hitGeo, hitMat);
        hitPlane.position.z = 0.38;
        hitPlane.userData = { playerId, nodeIndex: i };
        group.add(hitPlane);

        this.scene.add(group);
        this.hitMeshes.push(hitPlane);
        this.rigs.push({
          group,
          chassis,
          bevelRing,
          cavity,
          core,
          decoyPrism,
          ring,
          halo,
          shockwave,
          hitPlane,
          basePos: new THREE.Vector3(x, y, z),
          playerId,
          nodeIndex: i,
          lastFeedback: "none",
        });
      }

      // 2 volumetric 3D laser beam cylinders for Clutch Breach Chain (1->2->3)
      for (let s = 0; s < 2; s++) {
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0x00f5a0,
          transparent: true,
          opacity: 0.92,
        });
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.visible = false;
        beam.userData = { playerId, segment: s };
        this.scene.add(beam);
        this.laserBeams.push(beam);
      }
    };

    if (mode === "duel") {
      createGrid(1, -3.05, 0.80, 1.54);
      createGrid(2, 3.05, 0.80, 1.54);
      this.camera.position.set(0, 0.35, 11.4);
    } else {
      createGrid(1, 0, 1.02, 1.88);
      this.camera.position.set(0, 0.42, 9.6);
    }
    this.camera.lookAt(0, -0.05, 0);
  }

  resize(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    const portraitBoost = w / h < 0.85 ? 3.8 : w / h < 1.15 ? 1.8 : 0;
    const baseZ = this.currentMode === "duel" ? 11.4 : 9.6;
    this.camera.position.z = baseZ + portraitBoost;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(w, h);
  }

  pickNode(clientX: number, clientY: number): { playerId: 1 | 2; nodeIndex: number } | null {
    const rect = this.container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;
    return hits[0].object.userData as { playerId: 1 | 2; nodeIndex: number };
  }

  render(snapshot: MatchSnapshot, dtMs: number): ProjectedNodeLabel[] {
    this.rebuildRigs(snapshot.mode);
    const dtSec = Math.min(dtMs * 0.001, 0.05);
    this.clockTime += dtSec;

    if (this.particles) {
      this.particles.rotation.y = Math.sin(this.clockTime * 0.14) * 0.12;
    }

    // Step hit-burst spark particles
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dtSec;
      if (s.life >= s.maxLife) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      } else {
        s.mesh.position.addScaledVector(s.vel, dtSec);
        s.vel.multiplyScalar(0.92);
        s.mesh.rotation.x += dtSec * 8;
        s.mesh.rotation.y += dtSec * 6;
        const alpha = 1 - s.life / s.maxLife;
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
        s.mesh.scale.setScalar(alpha);
      }
    }

    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    const labels: ProjectedNodeLabel[] = [];
    const projVec = new THREE.Vector3();

    for (const rig of this.rigs) {
      const player: PlayerArenaState | undefined = snapshot.players.find((p) => p.playerId === rig.playerId);
      if (!player) continue;
      const node = player.nodes[rig.nodeIndex];

      const chassisMat = rig.chassis.material as THREE.MeshStandardMaterial;
      const bevelMat = rig.bevelRing.material as THREE.MeshBasicMaterial;
      const coreMat = rig.core.material as THREE.MeshStandardMaterial;
      const ringMat = rig.ring.material as THREE.MeshBasicMaterial;
      const haloMat = rig.halo.material as THREE.MeshBasicMaterial;
      const shockMat = rig.shockwave.material as THREE.MeshBasicMaterial;

      // Trigger particle burst when a fresh positive hit occurs
      if (node.hitFeedback !== rig.lastFeedback && (node.hitFeedback === "perfect" || node.hitFeedback === "good" || node.hitFeedback === "clutch")) {
        const sparkCol =
          node.hitFeedback === "perfect" ? 0xffd166 : node.hitFeedback === "clutch" ? 0x00f5a0 : 0x38d4ff;
        this.spawnSparks(rig.group.position, sparkCol, node.hitFeedback === "clutch" ? 14 : 9);
      }
      rig.lastFeedback = node.hitFeedback;

      if (node.kind === "hostile") {
        const life = Math.min(1, node.elapsedMs / Math.max(1, node.durationMs));
        const inGolden = node.elapsedMs <= node.goldenWindowMs;
        rig.group.position.z = rig.basePos.z + 0.48 * (1 - life * 0.3);
        rig.core.visible = true;
        rig.decoyPrism.visible = false;
        rig.core.rotation.z = this.clockTime * 1.5;

        const targetColor = node.surgeFromRival
          ? 0xff2b6a
          : inGolden
            ? 0x00aeef
            : 0xff3b6b;
        coreMat.color.setHex(targetColor);
        coreMat.emissive.setHex(targetColor);
        coreMat.emissiveIntensity = inGolden ? 2.1 : 1.75;
        chassisMat.emissive.setHex(targetColor);
        chassisMat.emissiveIntensity = 0.52;
        bevelMat.color.setHex(targetColor);
        bevelMat.opacity = 0.95;

        haloMat.color.setHex(targetColor);
        haloMat.opacity = 0.24 + Math.sin(this.clockTime * 10) * 0.06;
        rig.halo.scale.setScalar(1.06 + Math.sin(this.clockTime * 8) * 0.05);

        ringMat.color.setHex(inGolden ? 0xffd166 : 0xff3b6b);
        ringMat.opacity = 0.95;
        rig.ring.scale.setScalar(Math.max(0.60, 1.40 - life * 0.78));
      } else if (node.kind === "decoy") {
        const life = Math.min(1, node.elapsedMs / Math.max(1, node.durationMs));
        rig.group.position.z = rig.basePos.z + 0.40;
        rig.core.visible = false;
        rig.decoyPrism.visible = true;
        rig.decoyPrism.rotation.x = this.clockTime * 2.4;
        rig.decoyPrism.rotation.y = this.clockTime * 3.1;

        chassisMat.emissive.setHex(0xf59e0b);
        chassisMat.emissiveIntensity = 0.55;
        bevelMat.color.setHex(0xf59e0b);
        bevelMat.opacity = 0.95;
        haloMat.color.setHex(0xf59e0b);
        haloMat.opacity = 0.22;
        ringMat.color.setHex(0xffb020);
        ringMat.opacity = 0.85 * (1 - life * 0.35);
        rig.ring.scale.setScalar(1.1 + Math.sin(this.clockTime * 12) * 0.06);
      } else if (node.kind === "clutch") {
        const life = Math.min(1, node.elapsedMs / Math.max(1, node.durationMs));
        const isNext = node.clutchOrder === player.clutchProgress + 1;
        rig.group.position.z = rig.basePos.z + (isNext ? 0.62 : 0.36);
        rig.core.visible = true;
        rig.decoyPrism.visible = false;
        rig.core.rotation.z = -this.clockTime * 2.8;

        coreMat.color.setHex(0x00f5a0);
        coreMat.emissive.setHex(0x00f5a0);
        coreMat.emissiveIntensity = isNext ? 2.5 : 1.15;
        chassisMat.emissive.setHex(0x00f5a0);
        chassisMat.emissiveIntensity = isNext ? 0.8 : 0.34;
        bevelMat.color.setHex(0x00f5a0);
        bevelMat.opacity = isNext ? 1.0 : 0.6;
        haloMat.color.setHex(0x00f5a0);
        haloMat.opacity = isNext ? 0.34 : 0.14;
        ringMat.color.setHex(0x00f5a0);
        ringMat.opacity = isNext ? 1.0 : 0.5;
        rig.ring.scale.setScalar(Math.max(0.66, 1.42 - life * 0.7));
      } else {
        rig.group.position.z += (rig.basePos.z - rig.group.position.z) * 0.22;
        rig.core.visible = true;
        rig.decoyPrism.visible = false;
        coreMat.color.setHex(0x13263d);
        coreMat.emissive.setHex(0x00aeef);
        coreMat.emissiveIntensity = 0.24;
        chassisMat.emissive.setHex(0x0a192c);
        chassisMat.emissiveIntensity = 0.75;
        bevelMat.color.setHex(0x23658c);
        bevelMat.opacity = 0.72;
        haloMat.opacity = 0;
        ringMat.opacity = 0;
      }

      if (node.feedbackTimerMs > 0 && node.hitFeedback !== "none") {
        const t = 1 - node.feedbackTimerMs / 360;
        rig.shockwave.scale.setScalar(0.92 + t * 1.25);
        shockMat.opacity = Math.max(0, (1 - t) * 0.95);
        const col =
          node.hitFeedback === "perfect"
            ? 0xffd166
            : node.hitFeedback === "clutch"
              ? 0x00f5a0
              : node.hitFeedback === "decoy" || node.hitFeedback === "miss"
                ? 0xff3b6b
                : 0x38d4ff;
        shockMat.color.setHex(col);
      } else {
        shockMat.opacity = 0;
      }

      projVec.copy(rig.group.position);
      projVec.z += 0.4;
      projVec.project(this.camera);
      labels.push({
        playerId: rig.playerId,
        nodeIndex: rig.nodeIndex,
        x: (projVec.x * 0.5 + 0.5) * w,
        y: (-projVec.y * 0.5 + 0.5) * h,
        visible: projVec.z < 1,
        kind: node.kind,
        clutchOrder: node.clutchOrder,
        surgeFromRival: node.surgeFromRival,
        hitFeedback: node.hitFeedback,
      });
    }

    // Update volumetric 3D Clutch Breach Laser Beams (1->2->3)
    const up = new THREE.Vector3(0, 1, 0);
    for (const beam of this.laserBeams) {
      const { playerId, segment } = beam.userData as { playerId: 1 | 2; segment: number };
      const player = snapshot.players.find((p) => p.playerId === playerId);
      if (player && player.clutchChainIds.length === 3) {
        const aIdx = player.clutchChainIds[segment];
        const bIdx = player.clutchChainIds[segment + 1];
        const rigA = this.rigs.find((r) => r.playerId === playerId && r.nodeIndex === aIdx);
        const rigB = this.rigs.find((r) => r.playerId === playerId && r.nodeIndex === bIdx);
        if (rigA && rigB) {
          const pA = rigA.group.position.clone().setZ(rigA.group.position.z + 0.34);
          const pB = rigB.group.position.clone().setZ(rigB.group.position.z + 0.34);
          const dir = new THREE.Vector3().subVectors(pB, pA);
          const len = dir.length();
          beam.position.copy(pA).addScaledVector(dir, 0.5);
          beam.scale.set(1, len, 1);
          beam.quaternion.setFromUnitVectors(up, dir.normalize());
          beam.visible = true;
          continue;
        }
      }
      beam.visible = false;
    }

    this.renderer?.render(this.scene, this.camera);
    return labels;
  }

  dispose(): void {
    this.clearRigs();
    this.sparkGeo.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
