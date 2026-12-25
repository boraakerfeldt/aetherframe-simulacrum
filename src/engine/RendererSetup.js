import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export class RendererSetup {
  constructor(canvas) {
    this.canvas = canvas;
    this.quality = 'ultra';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070a14');
    this.scene.fog = new THREE.FogExp2('#090d1c', 0.0082);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 420);

    this._buildEnvironmentIBL();
    this._buildLighting();
    this._buildComposer();

    window.addEventListener('resize', () => this.onResize());
  }

  _buildEnvironmentIBL() {
    // Procedural HDR studio + Orokin Void environment map for rich metallic gold & clearcoat reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#090d1b');

    const makePanel = (color, intensity, w, h, pos, lookAt = [0, 0, 0]) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(...pos);
      mesh.lookAt(...lookAt);
      envScene.add(mesh);
    };

    // Overhead skylight dome strip
    makePanel('#d8e6ff', 3.2, 24, 24, [0, 14, 0]);
    // Warm Orokin gold key panel
    makePanel('#ffe2ad', 5.5, 12, 10, [11, 7, 10]);
    // Cool cyan rim light strip
    makePanel('#3fd6ff', 4.8, 16, 6, [-13, 5, -6]);
    // Violet arcane accent strip
    makePanel('#9e59ff', 3.8, 14, 5, [6, 3, -14]);
    // Subtle warm bounce floor
    makePanel('#26221c', 1.4, 30, 30, [0, -10, 0]);
    // Crisp specular edge highlights
    makePanel('#ffffff', 7.0, 4, 18, [16, 8, -2]);
    makePanel('#c2f0ff', 6.0, 3, 18, [-14, 9, 10]);

    const envRT = pmrem.fromScene(envScene, 0.035);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 1.15;
    pmrem.dispose();
  }

  _buildLighting() {
    this.hemiLight = new THREE.HemisphereLight('#b9d4ff', '#2a2238', 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff1d4', 2.8);
    this.keyLight.position.set(22, 34, 20);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 95;
    const d = 28;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Cool Warframe cyan silhouette rim light
    this.rimLight = new THREE.DirectionalLight('#4ad9ff', 1.55);
    this.rimLight.position.set(-24, 14, -22);
    this.scene.add(this.rimLight);

    // Dedicated warm spotlight over the Arsenal Pad
    this.arsenalSpot = new THREE.SpotLight('#ffebc2', 18, 26, Math.PI / 5, 0.5, 1.2);
    this.arsenalSpot.position.set(4, 11, 24);
    this.arsenalSpot.target.position.set(0, 1.2, 20);
    this.scene.add(this.arsenalSpot);
    this.scene.add(this.arsenalSpot.target);

    this.arsenalRim = new THREE.PointLight('#2ee6ff', 7, 16, 1.5);
    this.arsenalRim.position.set(-3.2, 2.2, 18.2);
    this.scene.add(this.arsenalRim);
  }

  _buildComposer() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, 2);

    this.renderTarget = new THREE.WebGLRenderTarget(w * pr, h * pr, {
      type: THREE.HalfFloatType,
      samples: 4
    });

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      0.52, // strength
      0.38, // radius
      0.86  // threshold
    );
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  setQuality(mode) {
    this.quality = mode;
    if (mode === 'ultra') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.52;
      this.renderer.shadowMap.enabled = true;
      this.scene.environmentIntensity = 1.15;
    } else {
      this.renderer.setPixelRatio(1);
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.34;
      this.renderer.shadowMap.enabled = false;
      this.scene.environmentIntensity = 0.9;
    }
    this.onResize();
  }

  updateShadowFollow(targetPos) {
    this.keyLight.position.set(targetPos.x + 22, targetPos.y + 34, targetPos.z + 20);
    this.keyLight.target.position.set(targetPos.x, targetPos.y, targetPos.z);
    this.keyLight.target.updateMatrixWorld();
  }

  setAccentColor(hex) {
    this.arsenalRim.color.set(hex);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  render() {
    if (this.quality === 'ultra') {
      this.composer.render();
    } else {
      this.composer.render();
    }
  }
}
