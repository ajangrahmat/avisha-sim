// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { describeParts, modelFileFor, sensorValuesFor } from '../simulation/world/worldBridge';
import { withBridge } from '../components/world/WorldPanel';

describe('world bridge', () => {
  it('describes only the parts the world can use', () => {
    const parts = describeParts([
      { id: 'oled', metadataId: 'ssd1306' },
      { id: 'earL', metadataId: 'servo' },
      { id: 'dht', metadataId: 'dht22' },
      { id: 'led1', metadataId: 'led' },
    ]);
    expect(parts.map((p) => p.id)).toEqual(['oled', 'earL', 'dht']);
    expect(parts[0].display).toEqual({ width: 128, height: 64 });
    expect(parts[1].outputs).toEqual(['angle']);
  });

  it('maps a model name to a plain .glb and refuses anything else', () => {
    expect(modelFileFor('desk-robot.1ee259004f.glb')).toBe('desk-robot.glb');
    expect(modelFileFor('desk-robot.glb')).toBe('desk-robot.glb');
    for (const bad of ['../x.glb', 'a/b.glb', 'x.gltf', '..%2fx.glb', '.glb', 'x.glb?y']) {
      expect(modelFileFor(bad)).toBeNull();
    }
  });

  it('turns set() into sensor updates only for inputs the part has', () => {
    const [pir, ldr] = describeParts([
      { id: 'pir', metadataId: 'pir-motion-sensor' },
      { id: 'ldr', metadataId: 'photoresistor-sensor' },
    ]);
    expect(sensorValuesFor(pir, { motion: true })).toEqual({ trigger: true });
    expect(sensorValuesFor(pir, { motion: false })).toBeNull();
    expect(sensorValuesFor(ldr, { lux: 500, temperature: 30 })).toEqual({ lux: 500 });
    expect(sensorValuesFor(ldr, { lux: 'x' })).toBeNull();
    expect(sensorValuesFor(undefined, { lux: 1 })).toBeNull();
  });

  it('injects the bridge before the page scripts', () => {
    const out = withBridge('<!doctype html><html><head><title>x</title><script type="importmap">{}</script></head>');
    expect(out.indexOf('window.velxio') < out.indexOf('importmap')).toBe(true);
    expect(withBridge('<p>hi</p>').startsWith('<script>')).toBe(true);
  });
});

import { vi, beforeEach, afterEach } from 'vitest';
import { WorldBridge } from '../simulation/world/worldBridge';
import * as sensors from '../simulation/SensorUpdateRegistry';

describe('WorldBridge messages', () => {
  const posted: any[] = [];
  const win = { postMessage: (m: unknown) => posted.push(m) } as unknown as Window;
  const frame = { contentWindow: win } as HTMLIFrameElement;
  let bridge: WorldBridge;
  const parts = describeParts([
    { id: 'ldr', metadataId: 'photoresistor-sensor' },
    { id: 'oled', metadataId: 'ssd1306' },
  ]);
  const fromPage = (data: object, source: unknown = win) =>
    window.dispatchEvent(new MessageEvent('message', { data: { tag: 'velxio-world', ...data }, source: source as Window }));

  beforeEach(() => {
    posted.length = 0;
    bridge = new WorldBridge({
      frame,
      getParts: () => parts,
      isRunning: () => true,
      getTheme: () => 'dark',
      fetchImpl: vi.fn(async () => new Response(new ArrayBuffer(8))) as unknown as typeof fetch,
    });
  });
  afterEach(() => bridge.dispose());

  it('forwards set() to the sensor only for a part with that input', () => {
    const spy = vi.spyOn(sensors, 'dispatchSensorUpdate').mockImplementation(() => {});
    fromPage({ type: 'set', id: 'ldr', values: { lux: 12 } });
    fromPage({ type: 'set', id: 'oled', values: { lux: 12 } });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('ldr', { lux: 12 });
    spy.mockRestore();
  });

  it('ignores messages that do not come from its own iframe', () => {
    const spy = vi.spyOn(sensors, 'dispatchSensorUpdate').mockImplementation(() => {});
    fromPage({ type: 'set', id: 'ldr', values: { lux: 12 } }, {});
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('answers a bad model name with an error and a good one with bytes', async () => {
    fromPage({ type: 'model', id: 1, name: '../etc/passwd' });
    fromPage({ type: 'model', id: 2, name: 'desk-robot.1ee259004f.glb' });
    await new Promise((r) => setTimeout(r, 20));
    const m1 = posted.find((m) => m.type === 'model' && m.id === 1);
    const m2 = posted.find((m) => m.type === 'model' && m.id === 2);
    expect(m1.error).toBeTruthy();
    expect(m2.bytes).toBeInstanceOf(ArrayBuffer);
  });
});
