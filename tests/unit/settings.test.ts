// Unit tests of the stored settings: pointer limits, validation of stored values, theme.
// Run with `npm test` (Node's built-in TypeScript support).
import assert from 'node:assert/strict';
import { clampPointer, DEFAULT_SETTINGS, DEFAULTS_VERSION, LASER_SIZES, loadSettings, POINTER_LIMITS, saveSettings, SIZE_PRESETS } from '../../src/ui/settings.ts';

// In-memory localStorage (Node's own needs --localstorage-file to be usable).
const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  },
});
const KEY = 'inkprez.settings.v1';
const stored = (value: unknown) => store.set(KEY, typeof value === 'string' ? value : JSON.stringify(value));

// clampPointer: range, step, non-finite input
assert.equal(clampPointer('laserSize', 25.6), 26);
assert.equal(clampPointer('laserSize', 2), 6);
assert.equal(clampPointer('blurSize', 5000), 1900);
assert.equal(clampPointer('magnifierZoom', 3.26), 3.25);
assert.equal(clampPointer('magnifierZoom', 2.123), 2.1);
assert.equal(clampPointer('blurStrength', Number.NaN), 1);
for (const [key, { min, max }] of Object.entries(POINTER_LIMITS)) {
  const def = DEFAULT_SETTINGS.pointer[key as keyof typeof POINTER_LIMITS];
  assert.ok(def >= min && def <= max, `default ${key} = ${def} is inside ${min}..${max}`);
  assert.equal(clampPointer(key as keyof typeof POINTER_LIMITS, def), def, `default ${key} is on the step grid`);
}
console.log('clampPointer: ok');

// Defaults: light theme, default pointers
store.clear();
let s = loadSettings();
assert.equal(s.theme, 'light');
assert.deepEqual(s.pointer, DEFAULT_SETTINGS.pointer);
assert.notEqual(s.pointer, DEFAULT_SETTINGS.pointer, 'a copy, not the defaults object');

// Stored values are validated: clamped, snapped, wrong types and colours replaced by defaults
stored({
  theme: 'dark',
  defaultsVersion: DEFAULTS_VERSION,
  pointer: { laserColor: '#00Ff00', laserSize: 500, magnifierZoom: 2.123, magnifierSize: 'big', blurSize: -5, blurStrength: null },
});
s = loadSettings();
assert.equal(s.theme, 'dark');
assert.deepEqual(s.pointer, {
  laserColor: '#00Ff00',
  laserSize: 160,
  magnifierZoom: 2.1,
  magnifierSize: DEFAULT_SETTINGS.pointer.magnifierSize,
  blurSize: 40,
  blurStrength: DEFAULT_SETTINGS.pointer.blurStrength,
});
for (const bad of ['red', '#12345', '#1234567', 'url(x)', 42]) {
  stored({ pointer: { laserColor: bad } });
  assert.equal(loadSettings().pointer.laserColor, DEFAULT_SETTINGS.pointer.laserColor, `colour ${String(bad)} rejected`);
}
stored({ theme: 'purple', pointer: 'nonsense' });
s = loadSettings();
assert.equal(s.theme, 'light', 'unknown theme falls back to light');
assert.deepEqual(s.pointer, DEFAULT_SETTINGS.pointer);
stored('{not json');
assert.deepEqual(loadSettings(), DEFAULT_SETTINGS, 'corrupt settings: defaults');
console.log('loadSettings validation: ok');

// Thinnest pen and smallest laser dot are the defaults; settings stored before that change
// pick them up once, later choices are kept.
store.clear();
s = loadSettings();
assert.equal(s.styles.pen.size, SIZE_PRESETS.pen[0]);
assert.equal(s.pointer.laserSize, LASER_SIZES[0]);
assert.equal(s.handedness, 'right');
const pen = { color: '#000000', size: SIZE_PRESETS.pen[2] };
stored({ styles: { pen }, pointer: { laserSize: 38 } });
s = loadSettings();
assert.equal(s.styles.pen.size, SIZE_PRESETS.pen[0], 'old pen size reset once');
assert.equal(s.styles.pen.color, '#000000', 'pen colour kept');
assert.equal(s.pointer.laserSize, LASER_SIZES[0], 'old laser size reset once');
assert.equal(s.defaultsVersion, DEFAULTS_VERSION);
stored({ defaultsVersion: DEFAULTS_VERSION, styles: { pen }, pointer: { laserSize: 38 } });
s = loadSettings();
assert.equal(s.styles.pen.size, SIZE_PRESETS.pen[2], 'a size chosen after the change is kept');
assert.equal(s.pointer.laserSize, 38);
stored({ handedness: 'left' });
assert.equal(loadSettings().handedness, 'left');
stored({ handedness: 'both' });
assert.equal(loadSettings().handedness, 'right', 'unknown hand falls back to right');
console.log('size defaults and handedness: ok');

// Round trip
store.clear();
s = loadSettings();
s.theme = 'dark';
s.pointer = { laserColor: '#123abc', laserSize: 54, magnifierZoom: 3.25, magnifierSize: 600, blurSize: 260, blurStrength: 14 };
saveSettings(s);
const back = loadSettings();
assert.equal(back.theme, 'dark');
assert.deepEqual(back.pointer, s.pointer);
console.log('save/load round trip: ok');
console.log('all settings tests passed');
