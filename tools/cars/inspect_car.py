#!/usr/bin/env python3
"""List what is in a car download, to write its import config quickly.

    inspect_car.py <source dir> [--pieces <material>]

Prints the size of the whole model (node transforms baked in), every material with its colour, its special
properties, its triangles and its box, and every mesh. With --pieces it lists the connected pieces of one
material, which shows whether a material is used for the wheels only.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_car import load, read_parts, material_name, total_box  # noqa: E402


def box_text(box):
    lo, hi = box
    return 'x %+.2f..%+.2f y %+.2f..%+.2f z %+.2f..%+.2f' % (lo[0], hi[0], lo[1], hi[1], lo[2], hi[2])


def about(material):
    pbr = material.get('pbrMetallicRoughness', {})
    colour = pbr.get('baseColorFactor', [1, 1, 1, 1])
    out = ['#%02x%02x%02x a%.2f' % tuple([round(255 * max(0, min(1, c)) ** (1 / 2.2)) for c in colour[:3]] + [colour[3]]),
           'metal %.1f rough %.1f' % (pbr.get('metallicFactor', 1), pbr.get('roughnessFactor', 1))]
    for key, short in (('baseColorTexture', 'colour map'), ('metallicRoughnessTexture', 'rough map')):
        if key in pbr:
            out.append(short)
    if 'normalTexture' in material:
        out.append('normal map')
    if material.get('emissiveFactor', [0, 0, 0]) != [0, 0, 0]:
        out.append('emissive')
    if material.get('alphaMode', 'OPAQUE') != 'OPAQUE':
        out.append(material['alphaMode'].lower())
    out.extend(e.replace('KHR_materials_', '') for e in material.get('extensions', {}))
    return ', '.join(out)


def main(args):
    doc, buffers = load(args[0])
    extras = doc.get('asset', {}).get('extras', {})
    print('%s by %s, %s' % (extras.get('title'), extras.get('author'), extras.get('license')))
    parts, left_out = read_parts(doc, buffers)
    lo, hi = total_box(parts)
    print('whole model: %s  (size x %.3f y %.3f z %.3f), %d triangles'
          % (box_text((lo, hi)), hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], sum(p.triangles for p in parts)))
    print('\nmaterials:')
    for index, material in enumerate(doc.get('materials', [])):
        mine = [p for p in parts if p.material == index]
        if not mine:
            print('  %-28s not used by triangles' % material.get('name'))
            continue
        print('  %-28s %7d tris  %s  | %s' % (material.get('name'), sum(p.triangles for p in mine),
                                             box_text(total_box(mine)), about(material)))
    print('\nmeshes (node path, material, triangles, box):')
    for p in parts:
        print('  %-40s %-26s %7d  %s' % ('/'.join(p.path[-2:]), material_name(doc, p.material), p.triangles, box_text(p.box())))
    for node, material, why in left_out:
        print('  not triangles: %s (%s), %s' % (node, material_name(doc, material), why))
    if '--pieces' in args:
        wanted = args[args.index('--pieces') + 1]
        for p in parts:
            if material_name(doc, p.material) != wanted:
                continue
            pieces = sorted((p.subset(t) for t in p.pieces()), key=lambda q: -q.triangles)
            print('\n%s in %s: %d pieces' % (wanted, p.path[-1], len(pieces)))
            for q in pieces[:60]:
                print('  %7d tris  %s' % (q.triangles, box_text(q.box())))


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
