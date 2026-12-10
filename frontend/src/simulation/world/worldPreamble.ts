/**
 * The page-side half of the 3D world bridge.
 *
 * `world.html` runs in a sandboxed iframe (`allow-scripts` only: no access to
 * the editor, its storage or its cookies). It cannot call the editor, so this
 * script is injected in front of the page's own scripts and defines
 * `window.velxio` on top of postMessage. The editor half is `worldBridge.ts`.
 *
 * Kept as a plain string, not a module: it is written into the iframe's
 * srcdoc as is. It must not contain a closing script tag.
 */
export const WORLD_PREAMBLE = String.raw`
(function () {
  'use strict';
  var TAG = 'velxio-world';
  var listeners = {};
  var frameCbs = [];
  var pending = {};
  var nextId = 1;
  var displays = {};
  var readyResolve;
  var readyPromise = new Promise(function (r) { readyResolve = r; });
  var lastWall = performance.now();

  function post(msg) {
    msg.tag = TAG;
    parent.postMessage(msg, '*');
  }
  function emit(name, arg) {
    var list = listeners[name];
    if (!list) return;
    list.slice().forEach(function (cb) { try { cb(arg); } catch (e) { console.error(e); } });
  }

  var velxio = {
    theme: 'dark',
    parts: [],
    ready: function () { post({ type: 'hello' }); return readyPromise; },
    model: function (name) {
      return new Promise(function (resolve, reject) {
        var id = nextId++;
        pending[id] = { resolve: resolve, reject: reject };
        post({ type: 'model', id: id, name: String(name) });
      });
    },
    set: function (id, values) { post({ type: 'set', id: String(id), values: values || {} }); },
    display: function (id, opts) {
      var d = displays[id];
      if (!d) {
        var cv = document.createElement('canvas');
        cv.width = 128; cv.height = 64;
        d = displays[id] = { canvas: cv, ctx: cv.getContext('2d') };
      }
      post({ type: 'display', id: String(id), fps: (opts && opts.fps) || 10 });
      return d.canvas;
    },
    undisplay: function (id) { delete displays[id]; post({ type: 'undisplay', id: String(id) }); },
    on: function (name, cb) {
      (listeners[name] = listeners[name] || []).push(cb);
      return function () {
        var list = listeners[name] || [];
        var i = list.indexOf(cb);
        if (i >= 0) list.splice(i, 1);
      };
    },
    onFrame: function (cb) { frameCbs.push(cb); },
    telemetry: function (obj) { post({ type: 'telemetry', data: obj }); }
  };
  window.addEventListener('error', function (e) {
    post({ type: 'error', message: String(e.message || 'error').slice(0, 300) });
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    post({ type: 'error', message: String((r && r.message) || r || 'error').slice(0, 300) });
  });
  Object.defineProperty(window, 'velxio', { value: velxio, writable: false, configurable: false });

  window.addEventListener('message', function (ev) {
    if (ev.source !== parent) return;
    var m = ev.data;
    if (!m || m.tag !== TAG) return;
    switch (m.type) {
      case 'init':
        velxio.theme = m.theme || 'dark';
        velxio.parts = m.parts || [];
        readyResolve();
        break;
      case 'binding':
        velxio.parts = m.parts || [];
        emit('binding');
        break;
      case 'theme':
        velxio.theme = m.theme;
        emit('theme', m.theme);
        break;
      case 'visibility':
      case 'reset':
      case 'command':
        emit(m.type, m.value);
        break;
      case 'model': {
        var p = pending[m.id];
        if (!p) break;
        delete pending[m.id];
        if (m.bytes) p.resolve(m.bytes); else p.reject(new Error(m.error || 'model not found'));
        break;
      }
      case 'frame': {
        var now = performance.now();
        var dt = Math.min(0.25, (now - lastWall) / 1000);
        lastWall = now;
        var f = { t: m.t, ratio: m.ratio, running: m.running, dt: dt, parts: m.parts || {} };
        frameCbs.forEach(function (cb) { try { cb(f); } catch (e) { console.error(e); } });
        break;
      }
      case 'pixels': {
        var d = displays[m.id];
        if (!d) break;
        if (d.canvas.width !== m.w || d.canvas.height !== m.h) { d.canvas.width = m.w; d.canvas.height = m.h; }
        d.ctx.putImageData(new ImageData(new Uint8ClampedArray(m.data), m.w, m.h), 0, 0);
        emit('display:' + m.id);
        break;
      }
    }
  });
})();
`;
