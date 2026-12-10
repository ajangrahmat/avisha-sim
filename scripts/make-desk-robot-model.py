#!/usr/bin/env python3
"""Build desk-robot.glb from the printed parts of robot_desktop (GPL-3.0).

    python3 scripts/make-desk-robot-model.py <robot_desktop>/cad/ensamblado frontend/public/models/desk-robot.glb

One glTF node per part, named as world.html expects. Coordinates stay in the
CAD's own frame (millimetres, Z up): the page knows that frame.
Source: https://github.com/davidmonterocrespo24/robot_desktop
"""
import json, struct, sys
from pathlib import Path
import numpy as np

PARTS = {
    'shell': 'carcasa', 'chassis': 'chasis', 'foot_r': 'pata_derecha', 'foot_l': 'pata_izquierda',
    'plug_1': 'tapon_frontal', 'plug_2': 'tapon_frontal_2', 'ear_r': 'oreja_derecha', 'ear_l': 'oreja_izquierda',
}

def load_stl(path):
    data = path.read_bytes()
    n = struct.unpack('<I', data[80:84])[0]
    if len(data) == 84 + 50 * n:
        a = np.frombuffer(data, dtype=np.dtype([('n', '<f4', 3), ('v', '<f4', (3, 3)), ('a', '<u2')]), count=n, offset=84)
        return a['v'].reshape(-1, 3).astype(np.float32)
    vs = [list(map(float, l.split()[1:4])) for l in data.decode('ascii', 'ignore').splitlines() if l.strip().startswith('vertex')]
    return np.array(vs, dtype=np.float32)

def main(src, out):
    src = Path(src)
    chunks, views, accessors, meshes, nodes = [], [], [], [], []
    off = 0
    for name, stem in PARTS.items():
        f = src / f'{stem}.stl'
        if not f.exists():
            print('missing', f, file=sys.stderr); continue
        v = load_stl(f).reshape(-1, 3, 3)
        nrm = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
        ln = np.linalg.norm(nrm, axis=1, keepdims=True); ln[ln == 0] = 1
        nrm = np.repeat(nrm / ln, 3, axis=0).astype(np.float32)
        pos = v.reshape(-1, 3)
        base = len(accessors)
        for arr, tgt in ((pos, True), (nrm, False)):
            b = arr.tobytes()
            views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(b), 'target': 34962})
            acc = {'bufferView': len(views) - 1, 'componentType': 5126, 'count': len(arr), 'type': 'VEC3'}
            if tgt: acc['min'] = pos.min(0).tolist(); acc['max'] = pos.max(0).tolist()
            accessors.append(acc); chunks.append(b); off += len(b)
        meshes.append({'name': name, 'primitives': [{'attributes': {'POSITION': base, 'NORMAL': base + 1}, 'mode': 4}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
    blob = b''.join(chunks)
    js = json.dumps({'asset': {'version': '2.0', 'generator': 'make-desk-robot-model.py (robot_desktop, GPL-3.0)'},
                     'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
                     'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4); blob += b'\0' * (-len(blob) % 4)
    total = 12 + 8 + len(js) + 8 + len(blob)
    Path(out).write_bytes(struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js +
                          struct.pack('<II', len(blob), 0x004E4942) + blob)
    print(f'{out}: {len(nodes)} parts, {total/1e6:.1f} MB')

if __name__ == '__main__':
    main(*sys.argv[1:3])
