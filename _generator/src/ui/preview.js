// preview.js – 3D-Vorschau mit three.js (Produktansicht und Druckplatten).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

const BED = 256;

export class Preview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = true;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9aa4, 1.15));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-160, -260, 380);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(220, 180, 160);
    this.scene.add(fill);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.meshes = [];
    this.view = 'product';
    this.useColors = true;
    this.data = null;
    this._loop = this._loop.bind(this);
    this._dirty = true;
    this.controls.addEventListener('change', () => { this._dirty = true; });
    new ResizeObserver(() => this.resize()).observe(canvas);
    requestAnimationFrame(this._loop);
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._dirty = true;
  }

  _loop() {
    requestAnimationFrame(this._loop);
    if (!this.canvas.clientWidth) return;
    const moved = this.controls.update();
    if (moved || this._dirty) {
      this.renderer.render(this.scene, this.camera);
      this._dirty = false;
    }
  }

  clear() {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.root.clear();
    this.meshes = [];
    this._dirty = true;
  }

  /** data = { meshes, plates, colors } aus dem Worker */
  setData(data) {
    this.data = data;
    this.show(this.view, true);
  }

  colorFor(slot) {
    const c = (this.data && this.data.colors[slot - 1]) || '#bbbbbb';
    return this.useColors ? c : '#e8e8e8';
  }

  show(view, fit = false) {
    this.view = view;
    this.clear();
    if (!this.data) return;
    const { meshes, plates } = this.data;
    const nPl = plates.length;
    if (view === 'plates') {
      // Druckplatten nebeneinander
      plates.forEach((pl, pi) => {
        const ox = pi * (BED + 40);
        const bed = new THREE.Mesh(new THREE.BoxGeometry(BED, BED, 1), new THREE.MeshStandardMaterial({ color: 0x3b4650, roughness: 0.9 }));
        bed.position.set(ox + BED / 2, BED / 2, -0.55);
        this.root.add(bed);
        this.meshes.push(bed);
        const ex = new THREE.Mesh(new THREE.BoxGeometry(18, 28, 1.2), new THREE.MeshStandardMaterial({ color: 0x8a3b30 }));
        ex.position.set(ox + 9, 14, -0.4);
        this.root.add(ex);
        this.meshes.push(ex);
        if (pl.primeTower && pl.towerPos) {
          const [tx0, ty0, tx1, ty1] = pl.towerPos;
          const th = Math.max(2, (pl.tower && pl.tower.height) || 5);
          const tw = new THREE.Mesh(new THREE.BoxGeometry(tx1 - tx0, ty1 - ty0, th), new THREE.MeshStandardMaterial({ color: 0xb0b8bf, transparent: true, opacity: 0.55 }));
          tw.position.set(ox + (tx0 + tx1) / 2, (ty0 + ty1) / 2, th / 2);
          this.root.add(tw);
          this.meshes.push(tw);
        }
      });
      for (const m of meshes) {
        if (m.view !== 'plate') continue;
        const o = plates[m.plate].objects[m.object];
        const ox = m.plate * (BED + 40);
        this._addMesh(m, [ox + o.x - (o.bbox[0] + o.bbox[3]) / 2, o.y - (o.bbox[1] + o.bbox[4]) / 2, -o.bbox[2]]);
      }
      if (fit || true) this.fit(this._bounds(), 'persp');
    } else {
      for (const m of meshes) if (m.view === 'product') this._addMesh(m, m.offset);
      this.fit(this._bounds(), 'persp');
    }
    this._dirty = true;
  }

  _addMesh(m, off) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
    g.setIndex(new THREE.BufferAttribute(m.indices, 1));
    g.computeBoundingBox();
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.colorFor(m.slot)), roughness: 0.82, metalness: 0.0, flatShading: true });
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(off[0], off[1], off[2]);
    mesh.userData.slot = m.slot;
    this.root.add(mesh);
    this.meshes.push(mesh);
  }

  recolor(colors, useColors) {
    if (this.data) this.data.colors = colors;
    this.useColors = useColors;
    for (const m of this.meshes) if (m.userData.slot) m.material.color.set(this.colorFor(m.userData.slot));
    this._dirty = true;
  }

  _bounds() {
    const box = new THREE.Box3();
    for (const m of this.meshes) box.expandByObject(m);
    return box;
  }

  fit(box, mode = 'persp') {
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y) * 0.62 + s.z;
    const d = r / Math.tan((this.camera.fov * Math.PI) / 360) * 1.05;
    this.controls.target.copy(c);
    if (mode === 'top') this.camera.position.set(c.x, c.y - 0.001, c.z + d);
    else this.camera.position.set(c.x - d * 0.18, c.y - d * 0.62, c.z + d * 0.78);
    this.camera.near = Math.max(0.5, d / 100);
    this.camera.far = d * 10;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this._dirty = true;
  }

  top() { this.fit(this._bounds(), 'top'); }
  persp() { this.fit(this._bounds(), 'persp'); }

  /** PNG-Bytes einer Ansicht in fester Größe (für Vorschaubild und Projektdatei). */
  async snapshot(view, w, h, plateIndex = null, mode = 'persp', bg = null) {
    const prevView = this.view;
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPos = this.camera.position.clone(), prevTarget = this.controls.target.clone(), prevAspect = this.camera.aspect;
    const prevColors = this.useColors;
    this.useColors = true;
    this.show(view);
    if (view === 'plates' && plateIndex != null) {
      // nur eine Platte zeigen
      const ox = plateIndex * (BED + 40);
      for (const m of this.meshes) {
        const b = new THREE.Box3().setFromObject(m);
        m.visible = b.max.x > ox - 1 && b.min.x < ox + BED + 1;
      }
      const box = new THREE.Box3(new THREE.Vector3(ox, 0, 0), new THREE.Vector3(ox + BED, BED, 20));
      for (const m of this.meshes) if (m.visible) box.expandByObject(m);
      this.fit(box, mode);
    } else {
      this.fit(this._bounds(), mode);
    }
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (bg != null) this.renderer.setClearColor(bg, 1);
    this.renderer.render(this.scene, this.camera);
    const blob = await new Promise((res) => this.canvas.toBlob(res, 'image/png'));
    this.renderer.setClearColor(0x000000, 0);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // zurücksetzen
    this.useColors = prevColors;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(prevSize.x, prevSize.y, false);
    this.camera.aspect = prevAspect;
    this.show(prevView);
    this.camera.position.copy(prevPos);
    this.controls.target.copy(prevTarget);
    this.camera.updateProjectionMatrix();
    this.resize();
    this._dirty = true;
    return bytes;
  }
}
