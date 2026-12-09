import * as THREE from 'three';
import { createSoftGlowSpriteTexture } from './ProceduralTextures';

export type ParticleBehaviorMode =
  | 'idle'
  | 'gold_dust'
  | 'arcane_spiral'
  | 'ember_rise'
  | 'cyber_bits'
  | 'starlight_fall'
  | 'suck_in'
  | 'warp_streaks'
  | 'burst_out'
  | 'swirl_ascend';

interface ParticleState {
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  radius: number;
  speed: number;
  baseColor: THREE.Color;
}

export class ParticleSystem3D {
  public readonly points: THREE.Points;
  private readonly maxCount = 420;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly states: ParticleState[] = [];
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly spriteTex: THREE.CanvasTexture;
  private mode: ParticleBehaviorMode = 'idle';
  private activeTargetCount = 35;
  private primaryColor = new THREE.Color('#ffd88a');
  private attractor = new THREE.Vector3(0, 0.2, 0);

  constructor() {
    this.positions = new Float32Array(this.maxCount * 3);
    this.colors = new Float32Array(this.maxCount * 3);

    for (let i = 0; i < this.maxCount; i++) {
      this.states.push({
        active: false,
        life: 0,
        maxLife: 2,
        vx: 0,
        vy: 0,
        vz: 0,
        angle: Math.random() * Math.PI * 2,
        radius: 0.5 + Math.random() * 2.5,
        speed: 0.6 + Math.random() * 1.4,
        baseColor: new THREE.Color('#ffd88a'),
      });
      this.positions[i * 3 + 1] = -999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.spriteTex = createSoftGlowSpriteTexture();
    this.material = new THREE.PointsMaterial({
      size: 0.14,
      map: this.spriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.setMode('idle', '#e8c474', 32);
  }

  public setAttractor(pos: THREE.Vector3): void {
    this.attractor.copy(pos);
  }

  public setMode(mode: ParticleBehaviorMode, colorHex: string, count: number): void {
    this.mode = mode;
    this.primaryColor.set(colorHex);
    this.activeTargetCount = Math.min(this.maxCount, Math.max(0, count));
    this.material.size =
      mode === 'warp_streaks' || mode === 'cyber_bits' ? 0.17 : mode === 'idle' ? 0.09 : 0.14;

    for (let i = 0; i < this.maxCount; i++) {
      const st = this.states[i];
      if (i < this.activeTargetCount) {
        if (!st.active) {
          this.respawnParticle(i, true);
        }
        st.baseColor.copy(this.primaryColor);
        if (Math.random() > 0.65) {
          st.baseColor.offsetHSL((Math.random() - 0.5) * 0.08, 0, 0.12);
        }
      } else {
        st.active = false;
        this.positions[i * 3 + 1] = -999;
      }
    }
  }

  public emitBurst(
    origin: THREE.Vector3,
    colorHex: string,
    count: number,
    speedScale = 1.8
  ): void {
    const col = new THREE.Color(colorHex);
    let spawned = 0;
    for (let i = 0; i < this.maxCount && spawned < count; i++) {
      const st = this.states[i];
      if (!st.active || i >= this.activeTargetCount) {
        st.active = true;
        st.life = 0;
        st.maxLife = 0.65 + Math.random() * 0.75;
        st.baseColor.copy(col).offsetHSL((Math.random() - 0.5) * 0.06, 0, 0.1);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.65;
        const spd = (0.45 + Math.random() * 1.1) * speedScale;
        st.vx = Math.cos(theta) * Math.sin(phi) * spd;
        st.vy = Math.cos(phi) * spd * 0.85 + 0.35;
        st.vz = Math.sin(theta) * Math.sin(phi) * spd;

        this.positions[i * 3] = origin.x + (Math.random() - 0.5) * 0.25;
        this.positions[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.12;
        this.positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.25;
        spawned++;
      }
    }
  }

  private respawnParticle(i: number, randomPhase = false): void {
    const st = this.states[i];
    st.active = true;
    st.maxLife = 1.6 + Math.random() * 2.2;
    st.life = randomPhase ? Math.random() * st.maxLife : 0;
    st.angle = Math.random() * Math.PI * 2;
    st.speed = 0.7 + Math.random() * 1.5;

    let x = 0;
    let y = 0;
    let z = 0;

    switch (this.mode) {
      case 'arcane_spiral':
      case 'swirl_ascend': {
        st.radius = 0.35 + Math.random() * 2.1;
        x = this.attractor.x + Math.cos(st.angle) * st.radius;
        y = this.attractor.y - 0.3 + Math.random() * 1.8;
        z = this.attractor.z + Math.sin(st.angle) * st.radius;
        st.vx = 0;
        st.vy = 0.45 + Math.random() * 0.7;
        st.vz = 0;
        break;
      }
      case 'ember_rise': {
        x = (Math.random() - 0.5) * 3.8;
        y = -0.35 + Math.random() * 0.5;
        z = (Math.random() - 0.5) * 2.8;
        st.vx = (Math.random() - 0.5) * 0.35;
        st.vy = 0.85 + Math.random() * 1.35;
        st.vz = (Math.random() - 0.5) * 0.35;
        break;
      }
      case 'starlight_fall': {
        x = (Math.random() - 0.5) * 5.2;
        y = 1.2 + Math.random() * 2.8;
        z = (Math.random() - 0.5) * 4.0;
        st.vx = (Math.random() - 0.5) * 0.15;
        st.vy = -(0.45 + Math.random() * 0.75);
        st.vz = (Math.random() - 0.5) * 0.15;
        break;
      }
      case 'suck_in': {
        st.radius = 1.6 + Math.random() * 2.6;
        const elev = (Math.random() - 0.2) * 2.1;
        x = this.attractor.x + Math.cos(st.angle) * st.radius;
        y = this.attractor.y + elev;
        z = this.attractor.z + Math.sin(st.angle) * st.radius;
        st.vx = 0;
        st.vy = 0;
        st.vz = 0;
        break;
      }
      case 'warp_streaks': {
        st.radius = 0.45 + Math.random() * 2.8;
        x = this.attractor.x + Math.cos(st.angle) * st.radius;
        y = this.attractor.y + Math.sin(st.angle) * st.radius * 0.7;
        z = this.attractor.z - 1.5 - Math.random() * 2.0;
        st.vx = 0;
        st.vy = 0;
        st.vz = 4.2 + Math.random() * 4.5;
        break;
      }
      case 'burst_out': {
        x = this.attractor.x + (Math.random() - 0.5) * 0.25;
        y = this.attractor.y + (Math.random() - 0.5) * 0.25;
        z = this.attractor.z + (Math.random() - 0.5) * 0.25;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI;
        const s = 1.2 + Math.random() * 2.4;
        st.vx = Math.cos(theta) * Math.sin(phi) * s;
        st.vy = Math.abs(Math.cos(phi)) * s + 0.3;
        st.vz = Math.sin(theta) * Math.sin(phi) * s;
        break;
      }
      case 'cyber_bits': {
        x = (Math.random() - 0.5) * 4.2;
        y = -0.2 + Math.random() * 2.6;
        z = (Math.random() - 0.5) * 3.0;
        st.vx = 0;
        st.vy = (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 0.6);
        st.vz = 0;
        break;
      }
      default: {
        x = (Math.random() - 0.5) * 4.8;
        y = -0.2 + Math.random() * 2.4;
        z = (Math.random() - 0.5) * 3.4;
        st.vx = (Math.random() - 0.5) * 0.14;
        st.vy = 0.08 + Math.random() * 0.2;
        st.vz = (Math.random() - 0.5) * 0.14;
        break;
      }
    }

    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
  }

  public update(dt: number, elapsed: number): void {
    for (let i = 0; i < this.maxCount; i++) {
      const st = this.states[i];
      if (!st.active) continue;

      st.life += dt;
      if (st.life >= st.maxLife) {
        if (i < this.activeTargetCount) {
          this.respawnParticle(i, false);
        } else {
          st.active = false;
          this.positions[i * 3 + 1] = -999;
          continue;
        }
      }

      const idx = i * 3;
      const lifeRatio = st.life / st.maxLife;
      const fade = Math.sin(lifeRatio * Math.PI);

      if (this.mode === 'arcane_spiral' || this.mode === 'swirl_ascend') {
        st.angle += dt * (1.8 + st.speed);
        const r = Math.max(0.15, st.radius * (1 - lifeRatio * 0.38));
        this.positions[idx] = this.attractor.x + Math.cos(st.angle) * r;
        this.positions[idx + 1] += st.vy * dt;
        this.positions[idx + 2] = this.attractor.z + Math.sin(st.angle) * r;
      } else if (this.mode === 'suck_in') {
        st.angle += dt * 4.2;
        const dx = this.attractor.x - this.positions[idx];
        const dy = this.attractor.y - this.positions[idx + 1];
        const dz = this.attractor.z - this.positions[idx + 2];
        const pull = 3.2 * dt;
        this.positions[idx] += dx * pull + Math.cos(st.angle) * 0.025;
        this.positions[idx + 1] += dy * pull;
        this.positions[idx + 2] += dz * pull + Math.sin(st.angle) * 0.025;
      } else {
        this.positions[idx] += st.vx * dt + Math.sin(elapsed * 2 + i) * 0.002;
        this.positions[idx + 1] += st.vy * dt;
        this.positions[idx + 2] += st.vz * dt;
      }

      this.colors[idx] = st.baseColor.r * fade;
      this.colors[idx + 1] = st.baseColor.g * fade;
      this.colors[idx + 2] = st.baseColor.b * fade;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.spriteTex.dispose();
  }
}
