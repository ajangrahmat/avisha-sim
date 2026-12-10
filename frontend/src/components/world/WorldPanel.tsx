import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditorStore } from '../../store/useEditorStore';
import { useSimulatorStore } from '../../store/useSimulatorStore';
import { WorldBridge, describeParts } from '../../simulation/world/worldBridge';
import { WORLD_PREAMBLE } from '../../simulation/world/worldPreamble';
import './WorldPanel.css';

const WORLD_FILE = 'world.html';
/** How long a page gets to call velxio.ready() before the panel says it did not start. */
const START_TIMEOUT_MS = 12000;

/** Put the bridge in front of the page's own scripts. */
export function withBridge(html: string): string {
  const tag = `<script>${WORLD_PREAMBLE}</script>`;
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + tag + html.slice(head.index + head[0].length);
  return tag + html;
}

function currentTheme(): 'dark' | 'light' {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

/**
 * The 3D world of a project: its `world.html`, in a sandboxed iframe that can
 * only talk to the circuit through WorldBridge.
 */
export const WorldPanel: React.FC = () => {
  const { t } = useTranslation();
  const liveHtml = useEditorStore((s) => s.files.find((f) => f.name === WORLD_FILE)?.content ?? null);
  // Editing world.html reloads the page; wait for a pause in typing so it
  // does not restart on every keystroke.
  const [html, setHtml] = useState(liveHtml);
  useEffect(() => {
    if (liveHtml === html) return;
    const id = window.setTimeout(() => setHtml(liveHtml), liveHtml === null || html === null ? 0 : 700);
    return () => window.clearTimeout(id);
  }, [liveHtml, html]);
  const components = useSimulatorStore((s) => s.components);
  const running = useSimulatorStore((s) => s.running);
  const resetNonce = useSimulatorStore((s) => s.sensorResetNonce);

  const [status, setStatus] = useState<'loading' | 'started' | 'stalled' | 'error'>('loading');
  const frameRef = useRef<HTMLIFrameElement>(null);
  const bridgeRef = useRef<WorldBridge | null>(null);
  const partsRef = useRef(describeParts(components));
  const runningRef = useRef(running);
  runningRef.current = running;

  const parts = useMemo(() => describeParts(components), [components]);
  const partsKey = parts.map((p) => `${p.id}:${p.outputs.length}${p.display ? 'd' : ''}`).join();
  const srcDoc = useMemo(() => (html ? withBridge(html) : null), [html]);

  useEffect(() => {
    partsRef.current = parts;
  }, [parts]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || srcDoc === null) return;
    setStatus('loading');
    const stall = window.setTimeout(
      () => setStatus((s) => (s === 'loading' ? 'stalled' : s)),
      START_TIMEOUT_MS,
    );
    const bridge = new WorldBridge({
      // A page that has started may log harmless errors later; only an early one counts.
      onStatus: (st) => setStatus((s) => (st === 'started' ? 'started' : s === 'started' ? s : 'error')),
      frame,
      getParts: () => partsRef.current,
      isRunning: () => runningRef.current,
      getTheme: currentTheme,
      baseUrl: import.meta.env.BASE_URL,
    });
    bridgeRef.current = bridge;
    const onLoad = () => bridge.init();
    frame.addEventListener('load', onLoad);
    const mo = new MutationObserver(() => bridge.theme());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const onVis = () => bridge.visibility(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      frame.removeEventListener('load', onLoad);
      document.removeEventListener('visibilitychange', onVis);
      mo.disconnect();
      window.clearTimeout(stall);
      bridge.dispose();
      bridgeRef.current = null;
    };
  }, [srcDoc]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    bridgeRef.current?.bindingChanged();
  }, [partsKey]);

  const firstReset = useRef(true);
  useEffect(() => {
    if (firstReset.current) {
      firstReset.current = false;
      return;
    }
    bridgeRef.current?.reset();
  }, [resetNonce]);

  if (srcDoc === null) {
    return (
      <div className="world-panel world-empty" data-testid="world-panel">
        <p className="world-empty-title">{t('editor.world.emptyTitle', 'No 3D world in this project')}</p>
        <p className="world-empty-body">
          {t(
            'editor.world.emptyBody',
            'Add a file named world.html to the project. It can show the circuit in 3D and read the OLED, servos and sensors.',
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="world-panel" data-testid="world-panel">
      <iframe
        ref={frameRef}
        className="world-frame"
        title={t('editor.world.title', '3D world')}
        sandbox="allow-scripts"
        srcDoc={srcDoc}
      />
      {(status === 'stalled' || status === 'error') && (
        <p className="world-notice" role="status">
          {status === 'error'
            ? t('editor.world.failed', 'The 3D page reported an error. Check the browser console (F12).')
            : t(
                'editor.world.stalled',
                'The 3D page did not start. It loads three.js from the internet, so check your connection.',
              )}
        </p>
      )}
    </div>
  );
};
