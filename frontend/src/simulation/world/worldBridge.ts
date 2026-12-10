/**
 * Editor-side half of the 3D world bridge.
 *
 * The world page lives in a sandboxed iframe and sees `window.velxio`
 * (worldPreamble.ts). Everything it can do goes through the messages handled
 * here, and each one is narrow on purpose:
 *
 *   page -> editor   set / display / undisplay / model / telemetry
 *   editor -> page   init / binding / frame / pixels / reset / theme / visibility / command
 *
 * The page never gets a handle on the simulator. It can nudge a sensor the
 * circuit already has, ask for the pixels of a display, and read one model
 * file out of /models. That is all.
 */
import { dispatchSensorUpdate } from '../SensorUpdateRegistry';

const TAG = 'velxio-world';

export interface WorldPart {
  id: string;
  display?: { width: number; height: number };
  inputs: { key: string }[];
  outputs: string[];
}

export interface CircuitComponent {
  id: string;
  metadataId: string;
}

/** Which circuit parts the world can see, and what each one offers it. */
export function describeParts(components: CircuitComponent[]): WorldPart[] {
  const parts: WorldPart[] = [];
  for (const c of components) {
    switch (c.metadataId) {
      case 'ssd1306':
      case 'ssd1306-i2c-4pin':
        parts.push({ id: c.id, display: { width: 128, height: 64 }, inputs: [], outputs: [] });
        break;
      case 'servo':
        parts.push({ id: c.id, inputs: [], outputs: ['angle'] });
        break;
      case 'photoresistor-sensor':
        parts.push({ id: c.id, inputs: [{ key: 'lux' }], outputs: [] });
        break;
      case 'dht22':
        parts.push({ id: c.id, inputs: [{ key: 'temperature' }, { key: 'humidity' }], outputs: [] });
        break;
      case 'pir-motion-sensor':
        parts.push({ id: c.id, inputs: [{ key: 'motion' }], outputs: [] });
        break;
    }
  }
  return parts;
}

/**
 * The model file a page asks for, mapped to a file in /models.
 * Pages name a file with a content hash in it ("desk-robot.1ee259004f.glb");
 * the hash is dropped. Anything that is not a plain .glb name is refused,
 * which is also what keeps "../" out.
 */
export function modelFileFor(name: string): string | null {
  const m = /^([a-z0-9][a-z0-9_-]{0,63})(\.[0-9a-f]{6,16})?\.glb$/i.exec(name);
  return m ? `${m[1]}.glb` : null;
}

/** What a page may set on a part, and the sensor update that becomes. */
export function sensorValuesFor(
  part: WorldPart | undefined,
  values: Record<string, unknown>,
): Record<string, number | boolean> | null {
  if (!part) return null;
  const out: Record<string, number | boolean> = {};
  for (const { key } of part.inputs) {
    const v = values[key];
    if (key === 'motion') {
      if (v === true) out.trigger = true;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[key] = v;
    }
  }
  return Object.keys(out).length ? out : null;
}

interface PartElement extends HTMLElement {
  angle?: number;
  imageData?: ImageData;
}

export interface WorldBridgeOptions {
  frame: HTMLIFrameElement;
  getParts: () => WorldPart[];
  isRunning: () => boolean;
  getTheme: () => 'dark' | 'light';
  onTelemetry?: (data: unknown) => void;
  /** The page asked for `velxio.ready()` (it started), or reported an error. */
  onStatus?: (status: 'started' | 'error', detail?: string) => void;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

const FRAME_MS = 33;

export class WorldBridge {
  private opts: WorldBridgeOptions;
  private displays = new Map<string, { everyMs: number; last: number }>();
  private timer: number | null = null;
  private started = performance.now();
  private disposed = false;
  private onMessage = (ev: MessageEvent) => this.handle(ev);

  constructor(opts: WorldBridgeOptions) {
    this.opts = opts;
    window.addEventListener('message', this.onMessage);
    this.timer = window.setInterval(() => this.tick(), FRAME_MS);
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('message', this.onMessage);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.displays.clear();
  }

  /** Tell the page a message from the editor. */
  send(type: string, extra: Record<string, unknown> = {}, transfer: Transferable[] = []) {
    this.opts.frame.contentWindow?.postMessage({ tag: TAG, type, ...extra }, '*', transfer);
  }

  init() {
    this.send('init', { theme: this.opts.getTheme(), parts: this.opts.getParts() });
  }
  bindingChanged() {
    this.displays.forEach((d) => (d.last = 0));
    this.send('binding', { parts: this.opts.getParts() });
  }
  reset() {
    this.send('reset');
  }
  theme() {
    this.send('theme', { theme: this.opts.getTheme() });
  }
  visibility(visible: boolean) {
    this.send('visibility', { value: visible });
  }
  command(c: unknown) {
    this.send('command', { value: c });
  }

  private handle(ev: MessageEvent) {
    if (this.disposed || ev.source !== this.opts.frame.contentWindow) return;
    const m = ev.data;
    if (!m || m.tag !== TAG || typeof m.type !== 'string') return;
    switch (m.type) {
      case 'set': {
        const part = this.opts.getParts().find((p) => p.id === m.id);
        const values = sensorValuesFor(part, m.values ?? {});
        if (values) dispatchSensorUpdate(m.id, values);
        break;
      }
      case 'display': {
        const part = this.opts.getParts().find((p) => p.id === m.id && p.display);
        if (!part) break;
        const fps = Math.min(30, Math.max(1, Number(m.fps) || 10));
        this.displays.set(m.id, { everyMs: 1000 / fps, last: 0 });
        break;
      }
      case 'undisplay':
        this.displays.delete(String(m.id));
        break;
      case 'hello':
        this.opts.onStatus?.('started');
        break;
      case 'error':
        this.opts.onStatus?.('error', String(m.message ?? ''));
        break;
      case 'telemetry':
        this.opts.onTelemetry?.(m.data);
        break;
      case 'model':
        void this.serveModel(Number(m.id), String(m.name));
        break;
    }
  }

  private async serveModel(id: number, name: string) {
    const file = modelFileFor(name);
    if (!file) {
      this.send('model', { id, error: 'unknown model' });
      return;
    }
    try {
      const base = this.opts.baseUrl ?? '/';
      const res = await (this.opts.fetchImpl ?? fetch)(`${base}models/${file}`);
      if (!res.ok) throw new Error(String(res.status));
      const bytes = await res.arrayBuffer();
      this.send('model', { id, bytes }, [bytes]);
    } catch {
      this.send('model', { id, error: 'model not found' });
    }
  }

  private tick() {
    // Nobody sees a hidden tab: skip the work (and the pixel copies).
    if (this.disposed || document.hidden) return;
    const now = performance.now();
    const parts: Record<string, { angle?: number }> = {};
    for (const p of this.opts.getParts()) {
      const el = document.getElementById(p.id) as PartElement | null;
      if (!el) continue;
      if (p.outputs.includes('angle') && typeof el.angle === 'number') {
        parts[p.id] = { angle: el.angle };
      }
      const d = this.displays.get(p.id);
      if (d && p.display && now - d.last >= d.everyMs && el.imageData) {
        d.last = now;
        const img = el.imageData;
        const data = img.data.slice().buffer;
        this.send('pixels', { id: p.id, w: img.width, h: img.height, data }, [data]);
      }
    }
    this.send('frame', {
      t: (now - this.started) / 1000,
      ratio: 1,
      running: this.opts.isRunning(),
      parts,
    });
  }
}
