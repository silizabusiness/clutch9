import * as THREE from "three";
import type { ArenaNode, GameMode, MatchSnapshot, PlayerArenaState } from "../engine/types";

interface NodeMeshRig {
  group: THREE.Group;
  frame: THREE.Mesh;
  core: THREE.Mesh;
  decoyPrism: THREE.Mesh;
  ring: THREE.Mesh;
  shockwave: THREE.Mesh;
  hitPlane: THREE.Mesh;
  basePos: THREE.Vector3;
  playerId: 1 | 2;
  nodeIndex: number;
  shockScale: number;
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
  private laserLines: THREE.Line[] = [];
  private particles: THREE.Points | null = null;
  private currentMode: GameMode | null = null;
  private clockTime = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06080d);
    this.scene.fog = new THREE.FogExp2(0x06080d, 0.042);

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 100);
    this.camera.position.set(0, 0.35, 9.8);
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
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.domElement.className = "arena-canvas";
      container.appendChild(this.renderer.domElement);
    } catch {
      this.renderer = null;
    }

    this.buildEnvironment();
    this.rebuildRigs("solo");
  }

  private buildEnvironment(): void {
    const ambient = new THREE.AmbientLight(0x88b4d8, 0.65);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0x00aeef, 2.2);
    keyLight.position.set(4, 7, 8);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38d4ff, 1.1);
    rimLight.position.set(-6, -3, 5);
    this.scene.add(rimLight);

    const backGlow = new THREE.PointLight(0x00aeef, 1.6, 22);
    backGlow.position.set(0, 1.2, -3.5);
    this.scene.add(backGlow);

    // Subtle futuristic obsidian floor grid
    const grid = new THREE.GridHelper(32, 32, 0x00aeef, 0x111a28);
    grid.position.set(0, -3.4, -2);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.28;
    this.scene.add(grid);

    // Subtle ceiling mirror grid
    const topGrid = new THREE.GridHelper(32, 24, 0x0c344c, 0x0b111c);
    topGrid.position.set(0, 4.2, -2);
    (topGrid.material as THREE.Material).transparent = true;
    (topGrid.material as THREE.Material).opacity = 0.16;
    this.scene.add(topGrid);

    // Floating ambient optical dust
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 16 - 8;
      positions[i * 3 + 1] = (Math.sin(i * 78.233) * 43758.5453 % 1) * 9 - 4.5;
      positions[i * 3 + 2] = -Math.abs((Math.sin(i * 39.425) * 43758.5453 % 1) * 8) - 1;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x38d4ff,
      size: 0.055,
      transparent: true,
      opacity: 0.42,
    });
    this.particles = new THREE.Points(pGeo, pMat);
    this.scene.add(this.particles);
  }

  private clearRigs(): void {
    for (const r of this.rigs) {
      this.scene.remove(r.group);
    }
    for (const l of this.laserLines) {
      this.scene.remove(l);
      l.geometry.dispose();
    }
    this.rigs = [];
    this.hitMeshes = [];
    this.laserLines = [];
  }

  private rebuildRigs(mode: GameMode): void {
    if (this.currentMode === mode) return;
    this.clearRigs();
    this.currentMode = mode;

    const frameGeo = new THREE.CylinderGeometry(0.68, 0.72, 0.16, 6);
    frameGeo.rotateX(Math.PI / 2);
    const coreGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.22, 6);
    coreGeo.rotateX(Math.PI / 2);
    const decoyGeo = new THREE.OctahedronGeometry(0.44, 0);
    const ringGeo = new THREE.RingGeometry(0.5, 0.58, 6);
    const shockGeo = new THREE.RingGeometry(0.52, 0.62, 24);
    const hitGeo = new THREE.PlaneGeometry(1.42, 1.42);

    const createGrid = (playerId: 1 | 2, offsetX: number, scale: number, spacing: number) => {
      for (let i = 0; i < 9; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = offsetX + (col - 1) * spacing;
        const y = (1 - row) * spacing + 0.05;
        const z = -Math.abs(col - 1) * 0.22;

        const group = new THREE.Group();
        group.position.set(x, y, z);
        group.scale.setScalar(scale);

        const frameMat = new THREE.MeshStandardMaterial({
          color: 0x161e2c,
          metalness: 0.85,
          roughness: 0.28,
          emissive: 0x040b14,
          emissiveIntensity: 0.5,
        });
        const frame = new THREE.Mesh(frameGeo, frameMat);
        group.add(frame);

        const coreMat = new THREE.MeshStandardMaterial({
          color: 0x0b1522,
          metalness: 0.4,
          roughness: 0.2,
          emissive: 0x00aeef,
          emissiveIntensity: 0.15,
          transparent: true,
          opacity: 0.92,
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.z = 0.06;
        group.add(core);

        const decoyMat = new THREE.MeshStandardMaterial({
          color: 0xffb020,
          metalness: 0.35,
          roughness: 0.18,
          emissive: 0xff8c00,
          emissiveIntensity: 1.35,
          transparent: true,
          opacity: 0.94,
        });
        const decoyPrism = new THREE.Mesh(decoyGeo, decoyMat);
        decoyPrism.position.z = 0.28;
        decoyPrism.visible = false;
        group.add(decoyPrism);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x00aeef,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.z = 0.22;
        group.add(ring);

        const shockMat = new THREE.MeshBasicMaterial({
          color: 0x38d4ff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        });
        const shockwave = new THREE.Mesh(shockGeo, shockMat);
        shockwave.position.z = 0.24;
        group.add(shockwave);

        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitPlane = new THREE.Mesh(hitGeo, hitMat);
        hitPlane.position.z = 0.35;
        hitPlane.userData = { playerId, nodeIndex: i };
        group.add(hitPlane);

        this.scene.add(group);
        this.hitMeshes.push(hitPlane);
        this.rigs.push({
          group,
          frame,
          core,
          decoyPrism,
          ring,
          shockwave,
          hitPlane,
          basePos: new THREE.Vector3(x, y, z),
          playerId,
          nodeIndex: i,
          shockScale: 1,
        });
      }

      // 2 laser segments for Clutch Breach Chain (1->2->3)
      for (let s = 0; s < 2; s++) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, -20),
          new THREE.Vector3(0, 0, -20),
        ]);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0x00f5a0,
          transparent: true,
          opacity: 0.9,
        });
        const line = new THREE.Line(lineGeo, lineMat);
        line.visible = false;
        line.userData = { playerId, segment: s };
        this.scene.add(line);
        this.laserLines.push(line);
      }
    };

    if (mode === "duel") {
      createGrid(1, -2.95, 0.78, 1.48);
      createGrid(2, 2.95, 0.78, 1.48);
      this.camera.position.set(0, 0.25, 11.4);
    } else {
      createGrid(1, 0, 1.0, 1.82);
      this.camera.position.set(0, 0.3, 9.6);
    }
    this.camera.lookAt(0, 0, 0);
  }

  resize(): void {
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    // Slightly pull camera back on portrait mobile so all 3 columns fit cleanly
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
    const data = hits[0].object.userData as { playerId: 1 | 2; nodeIndex: number };
    return data;
  }

  render(snapshot: MatchSnapshot, dtMs: number): ProjectedNodeLabel[] {
    this.rebuildRigs(snapshot.mode);
    this.clockTime += dtMs * 0.001;

    if (this.particles) {
      this.particles.rotation.y = Math.sin(this.clockTime * 0.14) * 0.12;
    }

    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    const labels: ProjectedNodeLabel[] = [];
    const projVec = new THREE.Vector3();

    for (const rig of this.rigs) {
      const player: PlayerArenaState | undefined = snapshot.players.find((p) => p.playerId === rig.playerId);
      if (!player) continue;
      const node = player.nodes[rig.nodeIndex];

      const frameMat = rig.frame.material as THREE.MeshStandardMaterial;
      const coreMat = rig.core.material as THREE.MeshStandardMaterial;
      const ringMat = rig.ring.material as THREE.MeshBasicMaterial;
      const shockMat = rig.shockwave.material as THREE.MeshBasicMaterial;

      if (node.kind === "hostile") {
        const life = Math.min(1, node.elapsedMs / Math.max(1, node.durationMs));
        const inGolden = node.elapsedMs <= node.goldenWindowMs;
        rig.group.position.z = rig.basePos.z + 0.42 * (1 - life * 0.35);
        rig.core.visible = true;
        rig.decoyPrism.visible = false;
        rig.core.rotation.z = this.clockTime * 1.4;

        const targetColor = node.surgeFromRival
          ? 0xff2b6a
          : inGolden
            ? 0x00aeef
            : 0xff3b6b;
        coreMat.color.setHex(targetColor);
        coreMat.emissive.setHex(targetColor);
        coreMat.emissiveIntensity = inGolden ? 1.85 : 1.5;
        frameMat.emissive.setHex(targetColor);
        frameMat.emissiveIntensity = 0.42;

        ringMat.color.setHex(inGolden ? 0xffd166 : 0xff3b6b);
        ringMat.opacity = 0.92;
        const ringScale = Math.max(0.58, 1.38 - life * 0.78);
        rig.ring.scale.setScalar(ringScale);
      } else if (node.kind === "decoy") {
        const life = Math.min(1, node.elapsedMs / Math.max(1, node.durationMs));
        rig.group.position.z = rig.basePos.z + 0.36;
        rig.core.visible = false;
        rig.decoyPrism.visible = true;
        rig.decoyPrism.rotation.x = this.clockTime * 2.4;
        rig.decoyPrism.rotation.y = this.clockTime * 3.1;
        frameMat.emissive.setHex(0xffb020);
        frameMat.emissiveIntensity = 0.55;
        ringMat.color.setHex(0xffb020);
        ringMat.opacity = 0.75 * (1 - life * 0.4);
        rig.ring.scale.setScalar(1.08 + Math.sin(this.clockTime * 12) * 0.05);
      } else if (node.kind === "clutch") {
        const life = Math.min(1, node.elapsedMs / Math.max(1, node.durationMs));
        const isNext = node.clutchOrder === player.clutchProgress + 1;
        rig.group.position.z = rig.basePos.z + (isNext ? 0.55 : 0.32);
        rig.core.visible = true;
        rig.decoyPrism.visible = false;
        rig.core.rotation.z = -this.clockTime * 2.8;
        coreMat.color.setHex(0x00f5a0);
        coreMat.emissive.setHex(0x00f5a0);
        coreMat.emissiveIntensity = isNext ? 2.3 : 1.0;
        frameMat.emissive.setHex(0x00f5a0);
        frameMat.emissiveIntensity = isNext ? 0.75 : 0.28;
        ringMat.color.setHex(0x00f5a0);
        ringMat.opacity = isNext ? 0.98 : 0.45;
        rig.ring.scale.setScalar(Math.max(0.65, 1.4 - life * 0.7));
      } else {
        rig.group.position.z += (rig.basePos.z - rig.group.position.z) * 0.22;
        rig.core.visible = true;
        rig.decoyPrism.visible = false;
        coreMat.color.setHex(0x0d1522);
        coreMat.emissive.setHex(0x00aeef);
        coreMat.emissiveIntensity = 0.12;
        frameMat.emissive.setHex(0x040b14);
        frameMat.emissiveIntensity = 0.35;
        ringMat.opacity = 0;
      }

      // Hit shockwave feedback
      if (node.feedbackTimerMs > 0 && node.hitFeedback !== "none") {
        const t = 1 - node.feedbackTimerMs / 360;
        rig.shockwave.scale.setScalar(0.9 + t * 1.15);
        shockMat.opacity = Math.max(0, (1 - t) * 0.9);
        const col =
          node.hitFeedback === "perfect"
            ? 0xffd166
            : node.hitFeedback === "clutch"
              ? 0x00f5a0
              : node.hitFeedback === "decoy" || node.hitFeedback === "miss"
                ? 0xff3b6b
                : 0x00aeef;
        shockMat.color.setHex(col);
      } else {
        shockMat.opacity = 0;
      }

      // Project node center to 2D for razor-sharp HUD labels
      projVec.copy(rig.group.position);
      projVec.z += 0.38;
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

    // Update Clutch Breach Laser Lines
    for (const line of this.laserLines) {
      const { playerId, segment } = line.userData as { playerId: 1 | 2; segment: number };
      const player = snapshot.players.find((p) => p.playerId === playerId);
      if (player && player.clutchChainIds.length === 3) {
        const aIdx = player.clutchChainIds[segment];
        const bIdx = player.clutchChainIds[segment + 1];
        const rigA = this.rigs.find((r) => r.playerId === playerId && r.nodeIndex === aIdx);
        const rigB = this.rigs.find((r) => r.playerId === playerId && r.nodeIndex === bIdx);
        if (rigA && rigB) {
          const pA = rigA.group.position.clone().setZ(rigA.group.position.z + 0.25);
          const pB = rigB.group.position.clone().setZ(rigB.group.position.z + 0.25);
          line.geometry.setFromPoints([pA, pB]);
          line.visible = true;
          continue;
        }
      }
      line.visible = false;
    }

    this.renderer?.render(this.scene, this.camera);
    return labels;
  }

  dispose(): void {
    this.clearRigs();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
