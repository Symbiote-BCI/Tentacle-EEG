import { useEffect, useRef, memo, useImperativeHandle, forwardRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACTIVE_CHANNELS, type ChannelMeta } from "./config/channels";

function heatColor(t: number): THREE.Color {
  t = Math.max(0, Math.min(1, t));
  const c0 = new THREE.Color(0.02, 0.02, 0.25);
  const c1 = new THREE.Color(0.00, 0.50, 0.80);
  const c2 = new THREE.Color(0.05, 0.78, 0.40);
  const c3 = new THREE.Color(0.95, 0.85, 0.10);
  const c4 = new THREE.Color(0.95, 0.10, 0.05);
  const s  = t * 4;
  if (s < 1) return c0.clone().lerp(c1, s);
  if (s < 2) return c1.clone().lerp(c2, s - 1);
  if (s < 3) return c2.clone().lerp(c3, s - 2);
  return c3.clone().lerp(c4, s - 3);
}

function computeHeat(
  vx: number, vy: number, vz: number,
  electrodes: { x: number; y: number; z: number; heat: number }[]
): number {
  let sumW = 0, sumWH = 0;
  for (const e of electrodes) {
    const w = 1 / ((vx - e.x) ** 2 + (vy - e.y) ** 2 + (vz - e.z) ** 2 + 0.01);
    sumW  += w;
    sumWH += w * e.heat;
  }
  return sumWH / sumW;
}

class OrbitControls {
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  target = new THREE.Vector3(0, 0, 0);

  private spherical       = new THREE.Spherical(3.8, Math.PI * 0.42, 0.3);
  private sphericalTarget = new THREE.Spherical(3.8, Math.PI * 0.42, 0.3);
  private panOffset       = new THREE.Vector3();
  private pointerDown     = false;
  private pointerButton   = 0;
  private lastX           = 0;
  private lastY           = 0;
  private pinchStartDist  = 0;
  private activeTouches: PointerEvent[] = [];

  minDistance   = 1.5;
  maxDistance   = 8;
  minPolarAngle = 0.05;
  maxPolarAngle = Math.PI - 0.05;
  dampingFactor = 0.08;
  rotateSpeed   = 0.006;
  panSpeed      = 0.004;
  zoomSpeed     = 0.1;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera     = camera;
    this.domElement = domElement;
    domElement.style.touchAction = "none";
    domElement.addEventListener("pointerdown",   this.onPointerDown);
    domElement.addEventListener("pointermove",   this.onPointerMove);
    domElement.addEventListener("pointerup",     this.onPointerUp);
    domElement.addEventListener("pointercancel", this.onPointerUp);
    domElement.addEventListener("pointerleave",  this.onPointerUp);
    domElement.addEventListener("wheel",         this.onWheel, { passive: false });
    domElement.addEventListener("contextmenu",   (e) => e.preventDefault());
    this.update();
  }

  private onPointerDown = (e: PointerEvent) => {
    this.domElement.setPointerCapture(e.pointerId);
    this.activeTouches.push(e);
    if (this.activeTouches.length === 2) {
      const dx = this.activeTouches[0].clientX - this.activeTouches[1].clientX;
      const dy = this.activeTouches[0].clientY - this.activeTouches[1].clientY;
      this.pinchStartDist = Math.sqrt(dx * dx + dy * dy);
    }
    this.pointerDown  = true;
    this.pointerButton = e.button;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.domElement.style.cursor = "grabbing";
  };

  private onPointerMove = (e: PointerEvent) => {
    const idx = this.activeTouches.findIndex((t) => t.pointerId === e.pointerId);
    if (idx >= 0) this.activeTouches[idx] = e;
    if (!this.pointerDown) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    if (this.activeTouches.length === 2) {
      const tdx  = this.activeTouches[0].clientX - this.activeTouches[1].clientX;
      const tdy  = this.activeTouches[0].clientY - this.activeTouches[1].clientY;
      const dist = Math.sqrt(tdx * tdx + tdy * tdy);
      this.sphericalTarget.radius = Math.max(this.minDistance,
        Math.min(this.maxDistance, this.sphericalTarget.radius + (this.pinchStartDist - dist) * 0.01));
      this.pinchStartDist = dist;
      this.lastX = e.clientX; this.lastY = e.clientY;
      return;
    }
    if (this.pointerButton === 0) {
      this.sphericalTarget.theta -= dx * this.rotateSpeed;
      this.sphericalTarget.phi    = Math.max(this.minPolarAngle,
        Math.min(this.maxPolarAngle, this.sphericalTarget.phi + dy * this.rotateSpeed));
    } else if (this.pointerButton === 2 || this.pointerButton === 1) {
      const up    = new THREE.Vector3().copy(this.camera.up).multiplyScalar(-dy * this.panSpeed);
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0).multiplyScalar(-dx * this.panSpeed);
      this.panOffset.add(up).add(right);
    }
    this.lastX = e.clientX; this.lastY = e.clientY;
  };

  private onPointerUp = (e: PointerEvent) => {
    this.domElement.releasePointerCapture(e.pointerId);
    this.activeTouches = this.activeTouches.filter((t) => t.pointerId !== e.pointerId);
    if (this.activeTouches.length === 0) {
      this.pointerDown = false;
      this.domElement.style.cursor = "grab";
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.sphericalTarget.radius = Math.max(this.minDistance,
      Math.min(this.maxDistance, this.sphericalTarget.radius + e.deltaY * this.zoomSpeed * 0.01));
  };

  update() {
    this.spherical.theta  += (this.sphericalTarget.theta  - this.spherical.theta)  * this.dampingFactor;
    this.spherical.phi    += (this.sphericalTarget.phi    - this.spherical.phi)    * this.dampingFactor;
    this.spherical.radius += (this.sphericalTarget.radius - this.spherical.radius) * this.dampingFactor;
    this.target.add(this.panOffset);
    this.panOffset.multiplyScalar(1 - this.dampingFactor);
    this.camera.position.copy(this.target).add(new THREE.Vector3().setFromSpherical(this.spherical));
    this.camera.lookAt(this.target);
  }

  dispose() {
    this.domElement.removeEventListener("pointerdown",   this.onPointerDown);
    this.domElement.removeEventListener("pointermove",   this.onPointerMove);
    this.domElement.removeEventListener("pointerup",     this.onPointerUp);
    this.domElement.removeEventListener("pointercancel", this.onPointerUp);
    this.domElement.removeEventListener("pointerleave",  this.onPointerUp);
    this.domElement.removeEventListener("wheel",         this.onWheel);
  }
}

function createElectrodeSprite(label: string, color: string): THREE.SpriteMaterial {
  const size   = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx    = canvas.getContext("2d")!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0,   color + "CC");
  grad.addColorStop(0.3, color + "88");
  grad.addColorStop(0.6, color + "33");
  grad.addColorStop(1.0, color + "00");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  ctx.font          = `bold ${size * 0.17}px "JetBrains Mono", monospace`;
  ctx.textAlign     = "center";
  ctx.textBaseline  = "top";
  ctx.fillStyle     = "#ffffff";
  ctx.shadowColor   = "#000000";
  ctx.shadowBlur    = 4;
  ctx.fillText(label, size / 2, size * 0.7);

  const texture       = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true, depthWrite: false, sizeAttenuation: true });
}

const BRAIN_VERT = /* glsl */ `
  attribute vec3 aHeatColor;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vHeatColor;
  void main() {
    vNormal    = normalize(normalMatrix * normal);
    vec4 wp    = modelMatrix * vec4(position, 1.0);
    vWorldPos  = wp.xyz;
    vHeatColor = aHeatColor;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BRAIN_FRAG = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec3 vHeatColor;
  void main() {
    vec3 l1   = normalize(vec3(0.3,  0.7,  0.8));
    vec3 l2   = normalize(vec3(-0.5, 0.2,  0.4));
    vec3 l3   = normalize(vec3(0.1, -0.4, -0.6));
    vec3 norm = normalize(vNormal);
    float lit = 0.22
              + max(dot(norm, l1), 0.0) * 0.48
              + max(dot(norm, l2), 0.0) * 0.18
              + max(dot(norm, l3), 0.0) * 0.08
              + (dot(norm, l1) * 0.5 + 0.5) * 0.06;
    float ao  = 0.88 + 0.12 * max(dot(norm, normalize(vWorldPos)), 0.0);
    gl_FragColor = vec4(vHeatColor * lit * ao, 0.96);
  }
`;

function eegToThree(pos: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(-pos.x, pos.z, pos.y);
}

function mergeGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  for (const geo of geometries) totalVerts += geo.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals   = new Float32Array(totalVerts * 3);
  const indices: number[] = [];
  let offset = 0;

  for (const geo of geometries) {
    const pos   = geo.attributes.position;
    const norm  = geo.attributes.normal;
    const count = pos.count;
    for (let i = 0; i < count; i++) {
      positions[(offset + i) * 3 + 0] = pos.getX(i);
      positions[(offset + i) * 3 + 1] = pos.getY(i);
      positions[(offset + i) * 3 + 2] = pos.getZ(i);
      if (norm) {
        normals[(offset + i) * 3 + 0] = norm.getX(i);
        normals[(offset + i) * 3 + 1] = norm.getY(i);
        normals[(offset + i) * 3 + 2] = norm.getZ(i);
      }
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) indices.push(geo.index.getX(i) + offset);
    } else {
      for (let i = 0; i < count; i++) indices.push(i + offset);
    }
    offset += count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal",   new THREE.BufferAttribute(normals,   3));
  merged.setIndex(indices);
  if (!geometries.some((g) => g.attributes.normal)) merged.computeVertexNormals();
  return merged;
}

export interface BrainMapHandle {
  captureSnapshot: () => string | null;
}

interface BrainMapProps {
  channelActivity: Record<number, number>;
}

const BrainMap3D = memo(forwardRef<BrainMapHandle, BrainMapProps>(({ channelActivity }, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const activityRef  = useRef(channelActivity);
  activityRef.current = channelActivity;
  const smoothedRef  = useRef<Record<number, number>>({});
  const rendererRef  = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef     = useRef<THREE.Scene | null>(null);
  const cameraRef    = useRef<THREE.PerspectiveCamera | null>(null);

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => {
      const r = rendererRef.current, s = sceneRef.current, c = cameraRef.current;
      if (!r || !s || !c) return null;
      r.render(s, c);
      return r.domElement.toDataURL("image/png");
    },
  }));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const W = container.clientWidth  || 600;
    const H = container.clientHeight || 500;

    const scene    = new THREE.Scene();
    sceneRef.current = scene;
    const camera   = new THREE.PerspectiveCamera(35, W / H, 0.1, 100);
    cameraRef.current = camera;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    rendererRef.current = renderer;
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    renderer.domElement.style.cursor = "grab";

    scene.add(new THREE.AmbientLight(0x404050, 0.3));
    const dl = new THREE.DirectionalLight(0xffffff, 0.4);
    dl.position.set(2, 4, 3);
    scene.add(dl);

    let brainGeo:    THREE.BufferGeometry | null = null;
    let vertPositions: { x: number; y: number; z: number }[] = [];
    let vertCount  = 0;
    let brainMesh: THREE.Mesh | null = null;
    const electrodeHandles: { sprite: THREE.Sprite; channel: ChannelMeta }[] = [];
    const disposables: { dispose: () => void }[] = [];

    const onResize = () => {
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    const loader = new GLTFLoader();
    loader.load("/brain.glb", (gltf) => {
      const model = gltf.scene;
      const box   = new THREE.Box3().setFromObject(model);
      const size  = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const scale = 2.0 / Math.max(size.x, size.y, size.z);

      const geometries: THREE.BufferGeometry[] = [];
      model.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          const geo = child.geometry.clone();
          child.updateWorldMatrix(true, false);
          geo.applyMatrix4(child.matrixWorld);
          geo.translate(-center.x, -center.y, -center.z);
          geo.scale(scale, scale, scale);
          geometries.push(geo);
        }
      });
      if (geometries.length === 0) return;

      const mergedGeo = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries);
      brainGeo  = mergedGeo;
      vertCount = mergedGeo.attributes.position.count;
      if (!mergedGeo.attributes.normal) mergedGeo.computeVertexNormals();

      const heatColors = new Float32Array(vertCount * 3);
      mergedGeo.setAttribute("aHeatColor", new THREE.BufferAttribute(heatColors, 3));

      const brainMat = new THREE.ShaderMaterial({
        vertexShader: BRAIN_VERT, fragmentShader: BRAIN_FRAG, transparent: true, side: THREE.DoubleSide,
      });
      disposables.push(brainMat);
      brainMesh = new THREE.Mesh(mergedGeo, brainMat);
      scene.add(brainMesh);

      const pos = mergedGeo.attributes.position;
      vertPositions = [];
      for (let i = 0; i < vertCount; i++) {
        vertPositions.push({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) });
      }

      mergedGeo.computeBoundingSphere();
      const brainRadius = mergedGeo.boundingSphere?.radius ?? 1;

      for (const ch of ACTIVE_CHANNELS) {
        const dir    = eegToThree(ch.pos3d).normalize();
        const origin = dir.clone().multiplyScalar(brainRadius * 5);
        const ray    = new THREE.Raycaster(origin, dir.clone().negate(), 0, brainRadius * 10);
        const hits   = ray.intersectObject(brainMesh!, false);
        const surface = hits.length > 0 ? hits[0].point.clone() : dir.clone().multiplyScalar(brainRadius);

        const spriteMat = createElectrodeSprite(ch.label, ch.color);
        disposables.push(spriteMat);
        if (spriteMat.map) disposables.push(spriteMat.map);

        const sprite = new THREE.Sprite(spriteMat);
        sprite.position.copy(surface).add(dir.clone().multiplyScalar(0.08));
        sprite.scale.setScalar(0.15);
        scene.add(sprite);
        electrodeHandles.push({ sprite, channel: ch });
      }

      for (const g of geometries) { if (g !== mergedGeo) g.dispose(); }
    }, undefined, (err) => console.error("Failed to load brain.glb:", err));

    let rafId = 0;
    const SMOOTH = 0.12;

    const animate = () => {
      controls.update();

      if (brainGeo && brainMesh && vertCount > 0) {
        const act = activityRef.current;
        const electrodes = ACTIVE_CHANNELS.map((ch) => {
          const target = act[ch.index] ?? 0;
          const prev   = smoothedRef.current[ch.index] ?? 0;
          const smooth = prev + (target - prev) * SMOOTH;
          smoothedRef.current[ch.index] = smooth;
          const p = eegToThree(ch.pos3d);
          return { x: p.x, y: p.y, z: p.z, heat: smooth };
        });

        const colorAttr = brainGeo.attributes.aHeatColor as THREE.BufferAttribute;
        for (let i = 0; i < vertCount; i++) {
          const vp  = vertPositions[i];
          const col = heatColor(computeHeat(vp.x, vp.y, vp.z, electrodes));
          colorAttr.setXYZ(i, col.r, col.g, col.b);
        }
        colorAttr.needsUpdate = true;

        for (const eh of electrodeHandles) {
          const heat = smoothedRef.current[eh.channel.index] ?? 0;
          eh.sprite.scale.setScalar(0.13 + heat * 0.06);
          (eh.sprite.material as THREE.SpriteMaterial).opacity = 0.5 + heat * 0.5;
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      controls.dispose();
      renderer.dispose();
      if (brainGeo) brainGeo.dispose();
      for (const d of disposables) d.dispose();
      for (const eh of electrodeHandles) {
        (eh.sprite.material as THREE.SpriteMaterial).map?.dispose();
        eh.sprite.material.dispose();
      }
      if (container.contains(renderer.domElement)) container.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={containerRef} style={{ width:"100%",height:"100%",borderRadius:16,overflow:"hidden" }}/>;
}));

export default BrainMap3D;
