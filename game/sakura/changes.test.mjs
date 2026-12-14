import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardControls } from '../sim/keys.js';
import { speedFactor, passLens } from '../view/speed.js';
import { spool } from './tuning.js';
import { apply } from './workshop/build.js';
import { dynamics } from './dynamics.js';
import { cars } from './cars.js';

test('a keyboard countersteer uses the selected rate all the way to opposite lock', () => {
  for (const hz of [30, 60, 180]) {
    const k = new KeyboardControls('soft', { steerUp: 2, steerBack: 1, steerOpposite: 5 });
    function hold(keys, time) {
      for(let i=0;i<Math.round(time*hz);i++) k.update(keys,1/hz);
      return k.steer;
    }
    assert.ok(Math.abs(hold({right:true},.1)-.2)<1e-6);
    assert.ok(Math.abs(hold({},.1)-.1)<1e-6);
    assert.equal(hold({right:true},.5),1);
    assert.ok(Math.abs(hold({left:true},.3)+.5)<1e-6);
    assert.ok(Math.abs(hold({left:true},.1)+1)<1e-6);
    k.reset(); assert.equal(k.steer,0);
  }
});
test('a faster chase has a wider field and a shorter distance, without increasing simulation speed', () => {
  const car=1,aspect=16/9;
  const slow=passLens(10/3.6,car,aspect),fast=passLens(100/3.6,car,aspect);
  assert.ok(fast.fov>55 && fast.distance<6.6);
  assert.ok(slow.fov<fast.fov && slow.distance>fast.distance);
  assert.equal(speedFactor(0),0);assert.equal(speedFactor(60),1);
});
test('turbo builds under load and vents on lift, stock has no boost', () => {
  const m={boost:0,rpm:6400,spec:{limit:8150}};
  const setup=(turbo)=>apply(cars[0],{v:2,parts:turbo?{turbo}:{},tune:{}});
  const run=(turbo,gas,n)=>{let torque;for(let i=0;i<n;i++)torque=spool(m,setup(turbo),1/180,gas,false);return torque};
  assert.equal(run(null,1,180),1);
  assert.ok(run('big',1,1)<1.02);
  assert.ok(run('big',1,180)>1.25);
  assert.ok(run('big',0,90)<1.01);
});


test('every car of the garage rolls on four independent wheels and the handbrake locks only the rear axle', () => {
  const session = { model: 0, assist: true, automatic: true };
  const { driver, place, integrate } = dynamics(session, [], () => {});
  for (let id = 0; id < cars.length; id++) {
    session.model = id;
    place(driver, 23, 1.57, 17.4, 0.51);
    assert.equal(driver.model, id);
    assert.equal(driver.rubber.length, 4);
    for (let i = 0; i < 80; i++) integrate(driver, { steer: 1, gas: 1, brake: 0, hand: i > 40 ? 1 : 0 }, 1 / 180);
    assert.ok(driver.rubber.every(t => Number.isFinite(t.load) && Number.isFinite(t.temperature)));
    assert.ok(driver.rubber.slice(2).every(t => t.omega === 0));
    assert.ok(driver.rubber.slice(0, 2).every(t => t.omega > 0));
    assert.ok(driver.smoking);
  }
});

test('preview revs and boost rise with the clutch open, with no torque to the axle', () => {
  const { driver, place, retune, transmission } = dynamics({model: 1, automatic: true}, [], () => {});
  place(driver, 23, 1.35, 0);
  retune(driver, apply(cars[1], { v: 2, parts: { turbo: 'big' }, tune: {} }));
  driver.gas = 1;
  for(let n=0;n<180;n++) transmission(driver, 1/180, { preview:true, clutch:1 });
  assert.ok(driver.motor.rpm > 7000 && driver.motor.boost > .6);
  assert.ok(Math.abs(driver.motor.driveTorque) < .001);
  assert.equal(driver.v, 0);
});

test('the packed car keeps its own chassis and gearing, and a heavy car gets the six gears', () => {
  const session = { model: 0, automatic: true };
  const { driver, place } = dynamics(session, [], () => {});
  place(driver, 23, 1.35, 0);
  const { length, half, offset, spacer, ...ae } = driver.cfg;
  assert.deepEqual(ae, { mass: 1010, base: 2.389, track: 1.425, radius: 0.3115, front: 0.536, height: 0.466, inertia: 1330, power: 186000, force: 7900, grip: 1.13 });
  assert.deepEqual(driver.motor.spec, { gears: [0, 3.54, 2.24, 1.58, 1.18, 0.92], final: 4.32, peak: 238, limit: 8420, idle: 970, fly: 0.195, cylinders: 4 });
  session.model = cars.findIndex((car) => car.key === 'r34');
  place(driver, 23, 1.35, 0);
  assert.deepEqual([driver.cfg.mass, driver.cfg.base, driver.cfg.front, driver.cfg.power], [1520, 2.66, 0.56, 318000]);
  const { gears, final, peak, cylinders } = driver.motor.spec;
  assert.deepEqual({ gears, final, peak, cylinders }, { gears: [0, 3.78, 2.37, 1.7, 1.31, 1.09, 0.86], final: 3.8, peak: 439, cylinders: 6 });
});
