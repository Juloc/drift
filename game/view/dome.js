import { T, V, scene, camera, renderer, frame, sunlight, fill, $ } from './world.js';
import { asset } from '../data/resources.js';
// Sample by world direction. The camera can look back over the ridge without dragging the sun with it.
export const bearing = frame(23).yaw + 0.42;
const sunDir = new V(Math.sin(bearing), 0.064, -Math.cos(bearing)).normalize();
let painted;
const drawn = new Promise((done) => (painted = done));
const tex = new T.TextureLoader().load(asset('assets/sky/sakura.png'), () => {
  window.dispatchEvent(new Event('resize'));
  painted();
});
const sky = new T.Mesh(
  new T.SphereGeometry(195, 64, 32),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { sky: { value: tex }, bearing: { value: bearing } },
    vertexShader: `varying vec3 ray;
 void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 ray;uniform sampler2D sky;uniform float bearing;
 void main(){
 vec3 d=normalize(ray);float a=atan(d.x,-d.z)-bearing;
 a=atan(sin(a),cos(a));float h=asin(clamp(d.y,-1.,1.));
 float u=.695+a/1.26;
 
 float phase=fract(a*2.0/3.14159265+.137);float farU=.015+.543*(1.-abs(phase*2.-1.));
 float rise=.012*sin(a*3.)+.007*cos(a*5.);
 vec3 mountains=texture2D(sky,vec2(farU,clamp(.572+(h-.056+rise)/.56,.002,.998))).rgb;
 vec3 colour=texture2D(sky,vec2(clamp(u,.001,.999),clamp(.572+(h-.064)/.505,.002,.998))).rgb;
 float mixEdge=max(smoothstep(.27,.38,a),smoothstep(.72,.875,-a));
 colour=mix(colour,mountains,mixEdge);
 colour*=mix(vec3(1.,.945,.957),vec3(.84,.9,1.07),.5-.5*cos(a));
 colour=mix(colour,vec3(.37,.32,.61),smoothstep(.185,.55,h));
 colour=mix(colour,vec3(.294,.184,.307),smoothstep(.13,.36,-h));
 gl_FragColor=vec4(colour,1.);
 }`
  })
);
sky.renderOrder = -999;
sky.frustumCulled = false;
scene.add(sky);
// The same sky as one small cube of reflections, for the materials of the whole car models only.
// It is never the scene's environment: the world and the two packed cars are lit as before.
let mirror;
export function environment() {
  return (mirror ??= drawn.then(() => {
    const room = new T.Scene();
    const around = sky.material.clone();
    around.uniforms.sky.value = tex;
    // The page shows the sky's colours as they are; a reflection needs them as light.
    around.fragmentShader = around.fragmentShader.replace('gl_FragColor=vec4(colour,1.);', 'gl_FragColor=vec4(pow(colour,vec3(2.2)),1.);');
    const ball = new T.Mesh(new T.SphereGeometry(40, 48, 24), around);
    room.add(ball);
    const maker = new T.PMREMGenerator(renderer);
    const cube = maker.fromScene(room, 0.02, 0.1, 100).texture;
    maker.dispose();
    ball.geometry.dispose();
    around.dispose();
    return cube;
  }));
}
export function horizon(target) {
  sky.position.copy(camera.position);
  sunlight.target.position.copy(target);
  sunlight.position.copy(target).addScaledVector(sunDir, 52);
  sunlight.position.y += 21;
  fill.position.set(-4, 3, 4);
  const projected = sunDir.clone().transformDirection(camera.matrixWorldInverse);
  const light = $('light'); // with two players each picture has its own glow (see within() in world.js)
  light.hidden = projected.z >= -0.05;
  if (!light.hidden) {
    projected.applyMatrix4(camera.projectionMatrix);
    light.style.setProperty('--sun', (projected.x + 1) * 50 + '%');
    light.style.setProperty('--sunY', (1 - projected.y) * 50 + '%');
  }
}
