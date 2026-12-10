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
