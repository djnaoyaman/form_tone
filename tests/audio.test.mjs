import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Run the shipped audio controller and its actual event handlers. The rest of
// the page is intentionally excluded; these tests model OS/browser failures,
// not the physical iPhone speaker or its hardware volume settings.
const app = await readFile(new URL('../docs/app.js', import.meta.url), 'utf8');
const end = app.indexOf("$$('[data-hero-frequency]').forEach");
assert.ok(end > 0, 'The audio-controller boundary must remain identifiable');
const audioSource = app.slice(0, end).replace(/^import[^\n]*\n/, '');

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

class Clock {
  now = 0;
  next = 0;
  timers = new Map();
  setTimeout = (fn, delay = 0) => {
    const id = ++this.next;
    this.timers.set(id, { at: this.now + Math.max(0, delay), fn });
    return id;
  };
  clearTimeout = id => this.timers.delete(id);
  async advance(ms) {
    const until = this.now + ms;
    await flush();
    for (;;) {
      const next = [...this.timers].filter(([, timer]) => timer.at <= until)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!next) break;
      const [id, timer] = next;
      this.now = timer.at;
      this.timers.delete(id);
      timer.fn();
      await flush();
    }
    this.now = until;
    await flush();
  }
}

class Target {
  listeners = new Map();
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(callback);
  }
  removeEventListener(type, callback) {
    this.listeners.set(type, (this.listeners.get(type) || []).filter(fn => fn !== callback));
  }
  emit(type) {
    const event = { type, target: this };
    const callbacks = [...(this.listeners.get(type) || [])];
    if (typeof this[`on${type}`] === 'function') callbacks.push(this[`on${type}`]);
    // Call synchronously, like dispatchEvent, while exposing async completion.
    return Promise.all(callbacks.map(fn => fn.call(this, event)));
  }
}

class Element extends Target {
  textContent = '';
  attributes = new Map();
  classes = new Set();
  offsetWidth = 1;
  classList = {
    add: (...names) => names.forEach(name => this.classes.add(name)),
    remove: (...names) => names.forEach(name => this.classes.delete(name)),
    contains: name => this.classes.has(name),
  };
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
}

class Param {
  value = 0;
  events = [];
  record(method, value, time) { this.events.push({ method, value, time }); }
  setValueAtTime(value, time) { this.value = value; this.record('set', value, time); }
  linearRampToValueAtTime(value, time) { this.record('ramp', value, time); }
  setTargetAtTime(value, time) { this.record('target', value, time); }
  cancelScheduledValues(time) { this.record('cancel', undefined, time); }
}

class AudioNode {
  connections = [];
  connect(node) { this.connections.push(node); return node; }
  disconnect() { this.connections.length = 0; }
}

function harness({ session = 'available', resumePlans = [] } = {}) {
  const clock = new Clock();
  const trace = [];
  const contexts = [];
  const plans = [...resumePlans];
  const elements = new Map(['sound-toggle', 'sound-label', 'audio-toast',
    'hero-wave-path', 'wave-432', 'wave-440'].map(id => [id, new Element()]));
  const document = Object.assign(new Target(), {
    hidden: false,
    documentElement: new Element(),
    querySelector: selector => elements.get(selector.replace(/^#/, '')) ?? null,
    querySelectorAll: selector => selector === '.is-playing'
      ? [...elements.values()].filter(el => el.classList.contains('is-playing')) : [],
  });
  const navigator = {};
  if (session !== 'absent') {
    let type = 'auto';
    navigator.audioSession = Object.defineProperty({}, 'type', {
      get: () => type,
      set(value) {
        trace.push(`session:${value}`);
        if (session === 'throws') throw new Error('OS denied audioSession');
        type = value;
      },
    });
  }

  class AudioContext extends Target {
    state = 'suspended';
    destination = new AudioNode();
    oscillators = [];
    resumeCalls = 0;
    suspendCalls = 0;
    closeCalls = 0;
    constructor() {
      super();
      contexts.push(this);
      trace.push('context:create');
    }
    get currentTime() { return clock.now / 1000; }
    transition(state) {
      this.state = state;
      trace.push(`state:${state}`);
      return this.emit('statechange');
    }
    resume() {
      this.resumeCalls++;
      trace.push('context:resume');
      if (this.state === 'closed') return Promise.reject(new Error('Closed context'));
      const plan = plans.shift();
      return Promise.resolve(plan?.promise).then(async () => {
        if (this.state === 'closed') throw new Error('Context closed during resume');
        await this.transition('running');
      });
    }
    suspend() {
      this.suspendCalls++;
      return this.transition('suspended');
    }
    close() {
      this.closeCalls++;
      return this.transition('closed');
    }
    createGain() {
      return Object.assign(new AudioNode(), { gain: new Param() });
    }
    createOscillator() {
      const oscillator = Object.assign(new AudioNode(), {
        frequency: new Param(),
        startAt: null,
        stopAt: null,
        endTimer: null,
        start(time = this.currentTime) {
          this.startAt = time;
          trace.push(`oscillator:start:${this.frequency.value}`);
        },
        stop(time = clock.now / 1000) {
          this.stopAt = time;
          clock.clearTimeout(this.endTimer);
          this.endTimer = clock.setTimeout(() => this.onended?.(),
            Math.max(0, time * 1000 - clock.now));
        },
      });
      this.oscillators.push(oscillator);
      return oscillator;
    }
  }

  const window = Object.assign(new Target(), {
    AudioContext,
    matchMedia: () => ({ matches: true }),
  });
  const context = vm.createContext({
    window, document, navigator,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    requestAnimationFrame: fn => clock.setTimeout(() => fn(clock.now), 16),
    cancelAnimationFrame: clock.clearTimeout,
    performance: { now: () => clock.now },
  });
  vm.runInContext(audioSource, context, { filename: 'docs/app.js (audio controller)' });
  context.updateSoundButton();

  return {
    clock, trace, contexts, context, document, window, elements,
    click: () => elements.get('sound-toggle').emit('click'),
    play: (...args) => context.playSound(...args),
    stop: () => context.stopPlayback(),
    isOn: () => elements.get('sound-toggle').getAttribute('aria-pressed') === 'true',
    isBusy: () => elements.get('sound-toggle').getAttribute('aria-busy') === 'true',
    oscillators: () => contexts.flatMap(item => item.oscillators),
  };
}

function assertOff(h) {
  assert.equal(h.isOn(), false);
  assert.equal(h.isBusy(), false);
  assert.equal(h.elements.get('sound-label').textContent, '音 OFF');
}

function reaches(node, destination, visited = new Set()) {
  if (node === destination) return true;
  if (visited.has(node)) return false;
  visited.add(node);
  return node.connections.some(next => reaches(next, destination, visited));
}

test('playback AudioSession is selected before context creation and resume', async () => {
  const h = harness();
  await h.click();
  const session = h.trace.indexOf('session:playback');
  assert.ok(session >= 0);
  assert.ok(session < h.trace.indexOf('context:create'));
  assert.ok(session < h.trace.indexOf('context:resume'));
});

test('the first gesture invokes resume synchronously, before losing user activation', async () => {
  const pending = deferred();
  const h = harness({ resumePlans: [pending] });
  const click = h.click();
  assert.equal(h.contexts.length, 1);
  assert.equal(h.contexts[0].resumeCalls, 1);
  assert.equal(h.isBusy(), true);
  pending.resolve();
  await click;
  assert.equal(h.isOn(), true);
});

test('the first ON gesture schedules a real, short confirmation tone', async () => {
  const h = harness();
  await h.click();
  assert.equal(h.isOn(), true);
  assert.equal(h.isBusy(), false);
  const [tone] = h.oscillators();
  assert.ok(tone, 'ON must produce a tone, not only a label change');
  assert.equal(tone.frequency.value, 440);
  assert.ok(tone.startAt >= 0);
  assert.ok(tone.stopAt > tone.startAt && tone.stopAt - tone.startAt <= 1);
  assert.ok(reaches(tone, h.contexts[0].destination));
  assert.ok(tone.connections[0].gain.events.some(event => event.value > 0),
    'The tone envelope must include a non-zero level');
});

test('a closed OS context is replaced on the next explicit play', async () => {
  const h = harness();
  await h.play([180]);
  const old = h.contexts[0];
  await old.close();
  assertOff(h);
  assert.equal(await h.play([360]), true);
  assert.equal(h.contexts.length, 2);
  assert.equal(old.resumeCalls, 1, 'Do not resume the closed context');
  assert.equal(h.contexts[1].oscillators[0].frequency.value, 360);
  assert.equal(h.isOn(), true);
});

test('stop during a pending resume prevents a late tone or ON state', async () => {
  const pending = deferred();
  const h = harness({ resumePlans: [pending] });
  const play = h.play([180]);
  h.stop();
  pending.resolve();
  assert.equal(await play, false);
  assertOff(h);
  assert.equal(h.oscillators().length, 0);
});

test('a second toggle cancels audio preparation without a late confirmation tone', async () => {
  const pending = deferred();
  const h = harness({ resumePlans: [pending] });
  const firstClick = h.click();
  await h.click();
  assertOff(h);
  pending.resolve();
  await firstClick;
  assertOff(h);
  assert.equal(h.oscillators().length, 0);
});

test('a resume that never completes times out, resets UI, and permits a fresh retry', async () => {
  const never = deferred();
  const h = harness({ resumePlans: [never] });
  let settled = false;
  const play = h.play([180]).then(result => { settled = true; return result; });
  await h.clock.advance(10_000);
  assert.equal(settled, true, 'A stalled OS resume must not leave preparation stuck');
  assert.equal(await play, false);
  assertOff(h);
  assert.equal(h.oscillators().length, 0);
  assert.equal(h.contexts[0].state, 'closed');
  assert.equal(await h.play([360]), true);
  assert.equal(h.contexts.length, 2);
  assert.equal(h.contexts[1].oscillators[0].frequency.value, 360);
});

test('a stale rejected resume cannot switch off a newer successful play', async () => {
  const oldResume = deferred();
  const h = harness({ resumePlans: [oldResume] });
  const older = h.play([180]);
  assert.equal(await h.play([360]), true);
  const [newTone] = h.oscillators();
  const scheduledEnd = newTone.stopAt;
  oldResume.reject(new Error('An obsolete OS resume failed'));
  assert.equal(await older, false);
  assert.equal(h.isOn(), true);
  assert.equal(h.isBusy(), false);
  assert.equal(newTone.frequency.value, 360);
  assert.equal(newTone.stopAt, scheduledEnd, 'The newer tone must not be cancelled');
  assert.equal(h.contexts[0].state, 'running');
});

test('hiding the tab stops active/future audio and cancels pending note feedback', async () => {
  const h = harness();
  const notes = [];
  await h.play([180, 360], { duration: 1, gap: .5, onNote: f => notes.push(f) });
  await h.clock.advance(35);
  assert.deepEqual(notes, [180]);
  h.document.hidden = true;
  await h.document.emit('visibilitychange');
  assertOff(h);
  assert.equal(h.contexts[0].state, 'suspended');
  for (const tone of h.oscillators()) {
    assert.ok(tone.stopAt <= h.clock.now / 1000 + .1);
  }
  const future = h.oscillators()[1];
  assert.ok(future.stopAt < future.startAt, 'The queued second tone must never begin');
  await h.clock.advance(1500);
  assert.deepEqual(notes, [180]);
  assert.equal(await h.play([540]), false, 'A hidden page must not resume audio');
  assert.equal(h.contexts[0].resumeCalls, 1);
});

test('optional AudioSession being absent or throwing does not block Web Audio', async t => {
  for (const session of ['absent', 'throws']) {
    await t.test(session, async () => {
      const h = harness({ session });
      await h.click();
      assert.equal(h.isOn(), true);
      assert.equal(h.oscillators()[0].frequency.value, 440);
      await h.click();
      assertOff(h);
    });
  }
});

test('initial suspended/interrupted statechange does not cancel an in-flight unlock', async () => {
  const pending = deferred();
  const h = harness({ resumePlans: [pending] });
  const play = h.play([180]);
  await h.contexts[0].transition('suspended');
  await h.contexts[0].transition('interrupted');
  assert.equal(h.isBusy(), true);
  pending.resolve();
  assert.equal(await play, true);
  assert.equal(h.isOn(), true);
  assert.equal(h.oscillators()[0].frequency.value, 180);
});

test('an OS interruption switches OFF and only a new gesture restarts playback', async () => {
  const h = harness();
  const feedback = [];
  await h.play([180, 540], { gap: .5, onNote: f => feedback.push(f) });
  await h.clock.advance(35);
  await h.contexts[0].transition('interrupted');
  assertOff(h);
  await h.clock.advance(1000);
  assert.deepEqual(feedback, [180]);
  assert.equal(h.contexts[0].resumeCalls, 1, 'Interruption must not trigger automatic resume');
  await h.click();
  assert.equal(h.contexts[0].resumeCalls, 2);
  assert.equal(h.isOn(), true);
  assert.equal(h.oscillators().at(-1).frequency.value, 440);
});
