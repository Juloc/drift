import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyboardControls } from '../sim/keys.js';
import { speedFactor, passLens } from '../view/speed.js';
import { spool } from './tuning.js';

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
  const run=(turbo,gas,n)=>{let torque;for(let i=0;i<n;i++)torque=spool(m,{turbo},1/180,gas,false);return torque};
  assert.equal(run(0,1,180),1);
  assert.ok(run(2,1,1)<1.02);
  assert.ok(run(2,1,180)>1.25);
  assert.ok(run(2,0,90)<1.01);
});

import { dynamics } from './dynamics.js';

test('all ten cars roll on four independent wheels and the handbrake locks only the rear axle', () => {
  const session = { model: 0, assist: true, automatic: true };
  const { driver, place, integrate } = dynamics(session, [], () => {});
  for (let id = 0; id < 10; id++) {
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
  const { driver, place, transmission } = dynamics({model: 1, automatic: true}, [], () => {});
  place(driver, 23, 1.35, 0);
  driver.setup.turbo = 2;
  driver.gas = 1;
  for(let n=0;n<180;n++) transmission(driver, 1/180, { preview:true, clutch:1 });
  assert.ok(driver.motor.rpm > 7000 && driver.motor.boost > .6);
  assert.ok(Math.abs(driver.motor.driveTorque) < .001);
  assert.equal(driver.v, 0);
});
