#!/usr/bin/env python3
"""Turn an original car download (scene.gltf + scene.bin + textures/) into one game-ready .glb.

The model is not changed: every triangle, every material and every texture stays as its author made it.
The tool only bakes the node transforms, turns the car (front to +z, up +y), scales it to its real length
in metres, puts it on y = 0 centred between its wheels, and hangs the four wheels on their own nodes
(wheel_fl, wheel_fr, wheel_rl, wheel_rr; the node origin is the wheel centre).

    import_car.py <source dir> <config.json> <out.glb>

Python standard library only. The config is described in tools/cars/README.md.
"""
import copy
import fnmatch
import json
import math
import os
import struct
import sys
import urllib.parse
from array import array

COMPONENT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
KIND = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}
IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
AXES = {'+x': (1, 0, 0), '-x': (-1, 0, 0), '+y': (0, 1, 0), '-y': (0, -1, 0), '+z': (0, 0, 1), '-z': (0, 0, -1)}
CORNERS = ('fl', 'fr', 'rl', 'rr')
# How the game reads a material name (game/view/car/fleet.js): these words decide a role.
ROLES = ('paint', 'glass', 'rubber', 'plastic', 'lamp_rear', 'lamp_front', 'light_rear', 'light_front')


def fail(text):
    sys.exit('import_car: ' + text)


# ---------- reading ----------

def load(source):
    """The glTF document and its buffers."""
    with open(os.path.join(source, 'scene.gltf'), encoding='utf-8') as f:
        doc = json.load(f)
    buffers = []
    for b in doc['buffers']:
        with open(os.path.join(source, urllib.parse.unquote(b['uri'])), 'rb') as f:
            buffers.append(f.read())
    return doc, buffers


def read_accessor(doc, buffers, index):
    """An accessor as a flat array and its width (3 for VEC3)."""
    a = doc['accessors'][index]
    if 'sparse' in a or 'bufferView' not in a:
        fail('sparse accessors are not supported')
    code, width = COMPONENT[a['componentType']], WIDTH[a['type']]
    view = doc['bufferViews'][a['bufferView']]
    data = buffers[view['buffer']]
    out = array(code)
    size = out.itemsize * width
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = view.get('byteStride') or size
    if stride == size:
        out.frombytes(data[start:start + a['count'] * size])
    else:
        for k in range(a['count']):
            out.frombytes(data[start + k * stride:start + k * stride + size])
    if sys.byteorder != 'little':
        out.byteswap()
    return out, width


def node_matrix(n):
    if 'matrix' in n:
        return list(n['matrix'])
    t, s = n.get('translation', [0, 0, 0]), n.get('scale', [1, 1, 1])
    x, y, z, w = n.get('rotation', [0, 0, 0, 1])
    return [
        (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
        2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
        2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
        t[0], t[1], t[2], 1]


def multiply(a, b):
    """a * b, both column-major as glTF writes them."""
    return [sum(a[k * 4 + r] * b[c * 4 + k] for k in range(4)) for c in range(4) for r in range(4)]


class Part:
    """One primitive: triangles of one material."""

    def __init__(self, path, mesh, material, pos, attrs, idx):
        self.path, self.mesh, self.material = path, mesh, material
        self.pos, self.attrs, self.idx = pos, attrs, idx

    @property
    def triangles(self):
        return len(self.idx) // 3

    def box(self):
        p = self.pos
        xs, ys, zs = p[0::3], p[1::3], p[2::3]
        return (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))

    def transform(self, m):
        """Apply a 4x4 matrix (column-major) to positions, normals and tangents."""
        a, b, c, tx = m[0], m[4], m[8], m[12]
        d, e, f, ty = m[1], m[5], m[9], m[13]
        g, h, i, tz = m[2], m[6], m[10], m[14]
        p = self.pos
        for k in range(0, len(p), 3):
            x, y, z = p[k], p[k + 1], p[k + 2]
            p[k], p[k + 1], p[k + 2] = a * x + b * y + c * z + tx, d * x + e * y + f * z + ty, g * x + h * y + i * z + tz
        det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
        if det == 0:
            fail('a node has a zero scale: ' + '/'.join(self.path))
        sign = 1 if det > 0 else -1
        if 'NORMAL' in self.attrs:  # normals go with the inverse transpose (the cofactors)
            n = self.attrs['NORMAL'][0]
            ca, cb, cc = (e * i - f * h) * sign, (f * g - d * i) * sign, (d * h - e * g) * sign
            cd, ce, cf = (c * h - b * i) * sign, (a * i - c * g) * sign, (b * g - a * h) * sign
            cg, ch, ci = (b * f - c * e) * sign, (c * d - a * f) * sign, (a * e - b * d) * sign
            for k in range(0, len(n), 3):
                x, y, z = n[k], n[k + 1], n[k + 2]
                u, v, w = ca * x + cb * y + cc * z, cd * x + ce * y + cf * z, cg * x + ch * y + ci * z
                length = math.sqrt(u * u + v * v + w * w) or 1
                n[k], n[k + 1], n[k + 2] = u / length, v / length, w / length
        if 'TANGENT' in self.attrs:
            t = self.attrs['TANGENT'][0]
            for k in range(0, len(t), 4):
                x, y, z = t[k], t[k + 1], t[k + 2]
                u, v, w = a * x + b * y + c * z, d * x + e * y + f * z, g * x + h * y + i * z
                length = math.sqrt(u * u + v * v + w * w) or 1
                t[k], t[k + 1], t[k + 2], t[k + 3] = u / length, v / length, w / length, t[k + 3] * sign
        if sign < 0:  # a mirrored node: turn every triangle round
            ix = self.idx
            for k in range(0, len(ix), 3):
                ix[k + 1], ix[k + 2] = ix[k + 2], ix[k + 1]

    def subset(self, triangles):
        """A new part with only these triangles (given as offsets into idx)."""
        remap, order, idx = {}, [], array('I')
        for t in triangles:
            for v in self.idx[t:t + 3]:
                if v not in remap:
                    remap[v] = len(order)
                    order.append(v)
                idx.append(remap[v])
        pos = array('f')
        for v in order:
            pos.extend(self.pos[v * 3:v * 3 + 3])
        attrs = {}
        for name, (data, width) in self.attrs.items():
            out = array(data.typecode)
            for v in order:
                out.extend(data[v * width:v * width + width])
            attrs[name] = (out, width)
        return Part(self.path, self.mesh, self.material, pos, attrs, idx)

    def pieces(self):
        """The connected pieces of this part, as lists of triangle offsets (vertices at one place count as one)."""
        p, weld, vid = self.pos, {}, []
        for k in range(0, len(p), 3):
            key = (round(p[k] * 20000), round(p[k + 1] * 20000), round(p[k + 2] * 20000))
            vid.append(weld.setdefault(key, len(weld)))
        parent = list(range(len(weld)))

        def find(v):
            while parent[v] != v:
                parent[v] = parent[parent[v]]
                v = parent[v]
            return v

        ix = self.idx
        for t in range(0, len(ix), 3):
            a = find(vid[ix[t]])
            for o in (1, 2):
                b = find(vid[ix[t + o]])
                if b != a:
                    parent[b] = a
        groups = {}
        for t in range(0, len(ix), 3):
            groups.setdefault(find(vid[ix[t]]), []).append(t)
        return list(groups.values())


def read_parts(doc, buffers):
    """Every triangle primitive of the scene with its node transforms baked in; and what was left out."""
    parts, left_out = [], []

    def walk(index, above, path):
        n = doc['nodes'][index]
        m = multiply(above, node_matrix(n))
        path = path + [n.get('name', 'node' + str(index))]
        if 'mesh' in n:
            mesh = doc['meshes'][n['mesh']]
            for prim in mesh['primitives']:
                if prim.get('mode', 4) != 4:
                    left_out.append((path[-1], prim.get('material'), 'mode ' + str(prim['mode'])))
                    continue
                attrs = {}
                for name, accessor in prim['attributes'].items():
                    data, width = read_accessor(doc, buffers, accessor)
                    if data.typecode != 'f':
                        fail('attribute ' + name + ' is not float; not supported')
                    attrs[name] = (data, width)
                pos = attrs.pop('POSITION')[0]
                if 'indices' in prim:
                    idx = array('I', read_accessor(doc, buffers, prim['indices'])[0])
                else:
                    idx = array('I', range(len(pos) // 3))
                part = Part(path, mesh.get('name', ''), prim.get('material'), pos, attrs, idx)
                part.transform(m)
                parts.append(part)
        for child in n.get('children', []):
            walk(child, m, path)

    for root in doc['scenes'][doc.get('scene', 0)]['nodes']:
        walk(root, IDENTITY, [])
    return parts, left_out


def material_name(doc, index):
    if index is None:
        return '(none)'
    return doc['materials'][index].get('name', 'material' + str(index))


def matches(name, patterns):
    return any(fnmatch.fnmatchcase(name, p) for p in patterns)


def total_box(parts):
    boxes = [p.box() for p in parts]
    return tuple(min(b[0][k] for b in boxes) for k in range(3)), tuple(max(b[1][k] for b in boxes) for k in range(3))


# ---------- writing ----------

class Writer:
    def __init__(self):
        self.bin, self.views, self.accessors = bytearray(), [], []

    def view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.bin += data
        self.views.append(v)
        return len(self.views) - 1

    def accessor(self, data, width, target, bounds=False):
        if sys.byteorder != 'little':
            data = array(data.typecode, data)
            data.byteswap()
        code = {v: k for k, v in COMPONENT.items()}[data.typecode]
        a = {'bufferView': self.view(data.tobytes(), target), 'componentType': code,
             'count': len(data) // width, 'type': KIND[width]}
        if bounds:
            a['min'] = [min(data[k::width]) for k in range(width)]
            a['max'] = [max(data[k::width]) for k in range(width)]
        self.accessors.append(a)
        return len(self.accessors) - 1

    def primitive(self, part, material):
        attributes = {'POSITION': self.accessor(part.pos, 3, 34962, True)}
        for name in sorted(part.attrs):
            data, width = part.attrs[name]
            attributes[name] = self.accessor(data, width, 34962)
        count = len(part.pos) // 3
        idx = part.idx if count > 65535 else array('H', part.idx)
        prim = {'attributes': attributes, 'indices': self.accessor(idx, 1, 34963), 'mode': 4}
        if material is not None:
            prim['material'] = material
        return prim


def join(parts):
    """Parts of one material and one set of attributes as one part."""
    if len(parts) == 1:
        return parts[0]
    first = parts[0]
    pos, idx = array('f'), array('I')
    attrs = {name: (array('f'), width) for name, (_, width) in first.attrs.items()}
    for p in parts:
        base = len(pos) // 3
        pos.extend(p.pos)
        idx.extend(v + base for v in p.idx)
        for name, (data, _) in p.attrs.items():
            attrs[name][0].extend(data)
    return Part(first.path, first.mesh, first.material, pos, attrs, idx)


def grouped(parts):
    """Parts joined per material (parts with other attributes stay apart)."""
    groups = {}
    for p in parts:
        key = (p.material, tuple(sorted((n, w) for n, (_, w) in p.attrs.items())))
        groups.setdefault(key, []).append(p)
    return [join(g) for g in groups.values()]


def texture_refs(obj, change):
    """Call change(index) on every texture reference inside a material and store what it returns."""
    if isinstance(obj, dict):
        for key, value in obj.items():
            if isinstance(value, dict) and 'index' in value and key.lower().endswith('texture'):
                value['index'] = change(value['index'])
            texture_refs(value, change)
    elif isinstance(obj, list):
        for value in obj:
            texture_refs(value, change)


def game_name(name, role):
    """The material name in the output: the role first when it has one; no role word by accident."""
    if role:
        return role + '__' + name
    low = name.lower()
    if low.startswith(('paint', 'glass', 'rubber', 'plastic')):
        name = 'x_' + name
    for word in ('lamp_rear', 'lamp_front', 'light_rear', 'light_front'):
        while word in name.lower():
            at = name.lower().index(word)
            name = name[:at + len(word.split('_')[0])] + '-' + name[at + len(word.split('_')[0]) + 1:]
    return name


def mime(data, uri):
    if data[:8] == b'\x89PNG\r\n\x1a\n':
        return 'image/png'
    if data[:2] == b'\xff\xd8':
        return 'image/jpeg'
    fail('texture is neither PNG nor JPEG: ' + uri)


# ---------- the import ----------

def turn_matrix(front, up, scale):
    """Rotation that brings the source's front to +z and its up to +y, with a scale."""
    f, u = AXES[front], AXES[up]
    if sum(a * b for a, b in zip(f, u)) != 0:
        fail('front and up must be different axes')
    x = (u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0])
    return [x[0] * scale, u[0] * scale, f[0] * scale, 0, x[1] * scale, u[1] * scale, f[1] * scale, 0,
            x[2] * scale, u[2] * scale, f[2] * scale, 0, 0, 0, 0, 1]


def steer_angle(parts):
    """How far a wheel has to be turned about y so that its axle lies along x (radians)."""
    n = sx = sz = 0
    for p in parts:
        n += len(p.pos) // 3
        sx += sum(p.pos[0::3])
        sz += sum(p.pos[2::3])
    mx, mz = sx / n, sz / n
    xx = zz = xz = 0
    for p in parts:
        for k in range(0, len(p.pos), 3):
            x, z = p.pos[k] - mx, p.pos[k + 2] - mz
            xx += x * x
            zz += z * z
            xz += x * z
    rolling = 0.5 * math.atan2(2 * xz, xx - zz)  # the wide direction of the wheel seen from above
    turn = math.pi / 2 - rolling
    return (turn + math.pi / 2) % math.pi - math.pi / 2


def move(x, y, z):
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]


def run(source, config_path, out_path):
    with open(config_path, encoding='utf-8') as f:
        config = json.load(f)
    doc, buffers = load(source)
    parts, left_out = read_parts(doc, buffers)
    name_of = lambda part: material_name(doc, part.material)

    drop = config.get('drop', {})
    kept = []
    for p in parts:
        if matches(name_of(p), drop.get('materials', [])) or any(matches(n, drop.get('nodes', [])) for n in p.path):
            left_out.append((p.path[-1], p.material, 'dropped by the config'))
        else:
            kept.append(p)
    parts = kept
    for node, material, why in left_out:
        print('left out: %s (%s), %s' % (node, material_name(doc, material), why))
    triangles_in = sum(p.triangles for p in parts)

    # turn and scale; centre roughly on the box, exactly on the wheels further down
    for p in parts:
        p.transform(turn_matrix(config.get('front', '+z'), config.get('up', '+y'), 1))
    lo, hi = total_box(parts)
    scale = config['length'] / (hi[2] - lo[2]) if 'length' in config else config.get('scale', 1)
    for p in parts:
        p.transform(multiply([scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 1],
                             move(-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2)))

    # wheels: whole nodes, or the connected pieces of the wheel materials
    w = config.get('wheels', {})
    body, pure, shared = [], [], []
    for p in parts:
        if any(matches(n, w.get('nodes', [])) for n in p.path):
            pure.append(p)
        elif matches(name_of(p), w.get('materials', [])):
            pure.extend(p.subset(t) for t in p.pieces())
        elif matches(name_of(p), w.get('shared', [])):
            shared.extend(p.subset(t) for t in p.pieces())
        else:
            body.append(p)
    if not pure:
        fail('the config names no wheel nodes or wheel materials that exist in the model')
    lo, hi = total_box(pure)
    cx, cz = (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2
    wheels = {c: [] for c in CORNERS}
    for p in pure:
        a, b = p.box()
        x, z = (a[0] + b[0]) / 2, (a[2] + b[2]) / 2
        if abs(x - cx) < 0.25 * (hi[0] - lo[0]) / 2 or abs(z - cz) < 0.25 * (hi[2] - lo[2]) / 2:
            print('WARNING: a wheel piece near the middle of the car (%s, %s) at x %.2f z %.2f, %d triangles'
                  % (p.path[-1], name_of(p), x, z, p.triangles))
        wheels[('f' if z > cz else 'r') + ('l' if x < cx else 'r')].append(p)
    boxes = {c: total_box(wheels[c]) if wheels[c] else fail('no wheel found at corner ' + c) for c in CORNERS}
    margin = w.get('margin', 0.02)
    for p in shared:
        a, b = p.box()
        mid = [(a[k] + b[k]) / 2 for k in range(3)]
        for c in CORNERS:
            if all(boxes[c][0][k] - margin <= mid[k] <= boxes[c][1][k] + margin for k in range(3)):
                wheels[c].append(p)
                break
        else:
            body.append(p)

    # a wheel the download shows steered is turned straight again (about its own centre); under 3 degrees
    # the measure is only the unevenness of the wheel itself (valve, caliper) and nothing is turned
    if w.get('straighten', True):
        for c in CORNERS:
            turn = steer_angle(wheels[c])
            if abs(turn) > math.radians(3):
                print('wheel_%s was steered %.1f degrees in the download; turned straight' % (c, math.degrees(turn)))
                mid = [(boxes[c][0][k] + boxes[c][1][k]) / 2 for k in range(3)]
                cos, sin = math.cos(turn), math.sin(turn)
                spin = multiply(move(*mid), multiply([cos, 0, sin, 0, 0, 1, 0, 0, -sin, 0, cos, 0, 0, 0, 0, 1],
                                                     move(-mid[0], -mid[1], -mid[2])))
                for p in wheels[c]:
                    p.transform(spin)
        boxes = {c: total_box(wheels[c]) for c in CORNERS}

    # exact place: on the ground, centred between the wheels
    centres = {c: [(boxes[c][0][k] + boxes[c][1][k]) / 2 for k in range(3)] for c in CORNERS}
    shift = move(-sum(centres[c][0] for c in CORNERS) / 4, -min(boxes[c][0][1] for c in CORNERS),
                 -sum(centres[c][2] for c in CORNERS) / 4)
    for p in body + [p for c in CORNERS for p in wheels[c]]:
        p.transform(shift)
    for c in CORNERS:
        centres[c] = [centres[c][k] + shift[12 + k] for k in range(3)]
        for p in wheels[c]:
            p.transform(move(-centres[c][0], -centres[c][1], -centres[c][2]))

    # materials, textures and pictures that are still in use
    roles = config.get('roles', {})
    for name, role in roles.items():
        if role not in ROLES:
            fail('unknown role %s for %s; known: %s' % (role, name, ', '.join(ROLES)))
        if name not in [m.get('name') for m in doc.get('materials', [])]:
            fail('the config gives a role to a material the model does not have: ' + name)
    writer = Writer()
    materials, material_at = [], {}
    used = sorted({p.material for p in body + [p for c in CORNERS for p in wheels[c]] if p.material is not None})
    textures, texture_at = [], {}

    def keep_texture(index):
        if index not in texture_at:
            texture_at[index] = len(textures)
            textures.append(copy.deepcopy(doc['textures'][index]))
        return texture_at[index]

    for index in used:
        m = copy.deepcopy(doc['materials'][index])
        m['name'] = game_name(material_name(doc, index), roles.get(material_name(doc, index)))
        texture_refs(m, keep_texture)
        material_at[index] = len(materials)
        materials.append(m)
    images, image_at = [], {}
    for t in textures:
        if 'source' not in t:
            fail('a texture without a plain picture (an extension format) is not supported')
        if t['source'] not in image_at:
            image = doc['images'][t['source']]
            with open(os.path.join(source, urllib.parse.unquote(image['uri'])), 'rb') as f:
                data = f.read()
            image_at[t['source']] = len(images)
            images.append({'name': os.path.basename(image['uri']), 'mimeType': mime(data, image['uri']),
                           'bufferView': writer.view(data)})
        t['source'] = image_at[t['source']]

    nodes, meshes = [], []

    def mesh_node(part, name):
        meshes.append({'name': name, 'primitives': [writer.primitive(part, material_at.get(part.material))]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
        return len(nodes) - 1

    root = []
    for part in grouped(body):
        root.append(mesh_node(part, 'body_' + name_of(part)))
    for c in CORNERS:
        children = [mesh_node(part, 'wheel_%s_%s' % (c, name_of(part))) for part in grouped(wheels[c])]
        nodes.append({'name': 'wheel_' + c, 'translation': centres[c], 'children': children})
        root.append(len(nodes) - 1)
    nodes.append({'name': config.get('key', 'car'), 'children': root})

    out = {
        'asset': {'version': '2.0', 'generator': 'drift tools/cars/import_car.py'},
        'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes,
        'materials': materials, 'accessors': writer.accessors, 'bufferViews': writer.views,
        'buffers': [{'byteLength': len(writer.bin)}]}
    if 'extras' in doc.get('asset', {}):  # author, licence, source and title of the download
        out['asset']['extras'] = doc['asset']['extras']
    if textures:
        out['textures'], out['images'] = textures, images
        if 'samplers' in doc:
            out['samplers'] = doc['samplers']
    for key in ('extensionsUsed', 'extensionsRequired'):
        if key in doc:
            out[key] = doc[key]
    text = json.dumps(out, separators=(',', ':')).encode('utf-8')
    text += b' ' * (-len(text) % 4)
    binary = bytes(writer.bin) + b'\0' * (-len(writer.bin) % 4)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(binary)))
        f.write(struct.pack('<I4s', len(text), b'JSON') + text)
        f.write(struct.pack('<I4s', len(binary), b'BIN\0') + binary)

    # the numbers that show a wrong import at once
    everything = body + [p for c in CORNERS for p in wheels[c]]
    triangles_out = sum(p.triangles for p in everything)
    lo, hi = total_box(body)
    print('%s: %d triangles (%d read), %d draw calls, %d materials, %d pictures, %.2f MB'
          % (out_path, triangles_out, triangles_in, len(meshes), len(materials), len(images),
             os.path.getsize(out_path) / 1e6))
    if triangles_out != triangles_in:
        fail('triangles were lost')
    print('body: %.3f long, %.3f wide, %.3f high (m), scale %.5f' % (hi[2] - lo[2], hi[0] - lo[0], hi[1], scale))
    for c in CORNERS:
        a, b = total_box(wheels[c])
        print('wheel_%s: centre x %+.3f y %.3f z %+.3f, %.3f across, %.3f wide, %d triangles'
              % (c, centres[c][0], centres[c][1], centres[c][2], max(b[1] - a[1], b[2] - a[2]), b[0] - a[0],
                 sum(p.triangles for p in wheels[c])))
    print('wheelbase %.3f, track front %.3f, rear %.3f'
          % ((centres['fl'][2] + centres['fr'][2] - centres['rl'][2] - centres['rr'][2]) / 2,
             centres['fr'][0] - centres['fl'][0], centres['rr'][0] - centres['rl'][0]))
    names = [m['name'] for m in materials]
    print('roles: ' + (', '.join(n for n in names if '__' in n) or 'none'))


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    run(sys.argv[1], sys.argv[2], sys.argv[3])
