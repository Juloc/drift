import { PRESETS, KeyboardControls } from '../sim/keys.js';

export function savedKeyboard() {
  try {
    return new KeyboardControls(
      localStorage.getItem('drift.keys') || 'soft',
      JSON.parse(localStorage.getItem('drift.keys.rates') || '{}')
    );
  } catch {
    return new KeyboardControls();
  }
}

// All sliders share the garage's device settings with the original lobby.
export function steeringPanel(root, kb, de) {
  const t = (a, b) => (de ? a : b);
  const add = (tag, text, parent = root) => {
    let el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  };
  const demo = new KeyboardControls('soft', kb.rates),
    held = new Set();
  const controls = [];
  const info = add(
    'p',
    t('A / D zum Testen · kurze Tastendrücke für kleine Korrekturen', 'Test with A / D · tap for fine corrections')
  );
  const meter = add('div', '');
  meter.className = 'wheel-meter';
  const pointer = add('i', '', meter);
  function save() {
    kb.setMode('soft', kb.rates);
    demo.setMode('soft', kb.rates);
    try {
      localStorage.setItem('drift.keys.rates', JSON.stringify(kb.rates));
      localStorage.setItem('drift.keys', 'soft');
    } catch {}
  }
  for (let [key, label, max] of [
    ['steerUp', t('Einlenken', 'Turn in'), 8],
    ['steerBack', t('Rücklauf', 'Return to centre'), 10],
    ['steerOpposite', t('Richtungswechsel', 'Reverse lock'), 14]
  ]) {
    const row = add('label', label),
      out = add('output', '', row),
      input = add('input', '', row);
    input.type = 'range';
    input.min = 0.5;
    input.max = max;
    input.step = 0.1;
    input.value = kb.rates[key];
    const show = () => {
      out.textContent = Math.round((key === 'steerOpposite' ? 2000 : 1000) / input.value) + ' ms';
    };
    input.oninput = () => {
      kb.rates[key] = +input.value;
      save();
      show();
    };
    show();
    controls.push(() => {
      input.value = PRESETS.soft[key];
      input.oninput();
    });
  }
  add(
    'p',
    t(
      'Nach rechts wird die Lenkung schneller. Zeiten gelten für den vollen Tastenweg.',
      'Slide right for a faster response. Times refer to full keyboard travel.'
    )
  );
  const reset = add('button', t('Standardwerte', 'Defaults'));
  reset.type = 'button';
  reset.onclick = () => controls.forEach((fn) => fn());
  let prev = 0,
    raf = 0;
  function frame(now) {
    const value = demo.update({ left: held.has('KeyA'), right: held.has('KeyD') }, Math.min(0.08, (now - prev) / 1000));
    prev = now;
    pointer.style.left = 50 + value.steer * 49 + '%';
    raf = requestAnimationFrame(frame);
  }
  const release = () => held.clear();
  window.addEventListener('blur', release);
  return {
    start() {
      if (!raf) {
        prev = performance.now();
        raf = requestAnimationFrame(frame);
      }
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      demo.reset();
      held.clear();
    },
    key(e) {
      if (!['KeyA', 'KeyD'].includes(e.code)) return false;
      if (e.type === 'keydown') held.add(e.code);
      else held.delete(e.code);
      return true;
    }
  };
}

export function lobbySteering(input, de) {
  const box = document.createElement('dialog');
  box.className = 'steering-panel';
  document.body.append(box);
  const title = document.createElement('h2');
  title.textContent = de ? 'PC-Lenkung' : 'Keyboard steering';
  box.append(title);
  const panel = steeringPanel(box, input.kb, de);
  const done = document.createElement('button');
  done.textContent = de ? 'Fertig' : 'Done';
  done.onclick = () => box.close();
  box.append(done);
  box.addEventListener('close', () => {
    panel.stop();
    input.clear();
  });
  const keys = (e) => {
    if (box.open) {
      e.stopImmediatePropagation();
      panel.key(e);
      if (e.code === 'KeyO' && e.type === 'keydown' && !e.repeat) box.close();
    } else if (
      e.code === 'KeyO' &&
      e.type === 'keydown' &&
      !e.repeat &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.target.closest('input,textarea,[contenteditable]')
    ) {
      input.clear();
      box.showModal();
      panel.start();
      e.stopImmediatePropagation();
    }
  };
  for (const type of ['keydown', 'keyup']) window.addEventListener(type, keys, true);
}
