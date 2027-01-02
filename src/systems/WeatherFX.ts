import * as T from "three";
/** Same 384 local streaks on desktop/mobile; shader wraps them around the camera. */
export class WeatherFX {
  readonly group = new T.Group();
  private time = { value: 0 };
  private material: T.ShaderMaterial;
  constructor() {
    const positions: number[] = [];
    const ends: number[] = [];
    let seed = 27;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 384; i++) {
      const x = (random() - 0.5) * 44,
        y = random() * 24,
        z = (random() - 0.5) * 44;
      positions.push(x, y, z, x - 0.06, y + 0.55, z + 0.04);
      ends.push(0, 1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("streakEnd", new T.Float32BufferAttribute(ends, 1));
    this.material = new T.ShaderMaterial({
      uniforms: { clock: this.time, rain: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader:
        "uniform float clock;attribute float streakEnd; void main(){ vec3 p=position;p.y=mod(p.y-streakEnd*.55-clock*22.,24.)-5.+streakEnd*.55; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}",
      fragmentShader:
        "uniform float rain;void main(){gl_FragColor=vec4(.68,.82,.92,rain*.38);}",
    });
    const lines = new T.LineSegments(geo, this.material);
    lines.frustumCulled = false;
    this.group.add(lines);
    this.group.visible = false;
  }
  update(time: number, rain: number, camera: T.Camera) {
    this.time.value = time;
    this.material.uniforms.rain.value = rain;
    this.group.visible = rain > 0.02;
    this.group.position.copy(camera.position);
  }
}
