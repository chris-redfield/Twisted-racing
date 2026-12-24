#!/usr/bin/env python3
"""
fbx_skin.py - apply an FBX's SKIN to its mesh, so a rigged pack arrives in the
pose it was authored in rather than in its bind pose.

    python3 tools/fbx_skin.py model.fbx -o posed.obj
    from fbx_skin import skinned_objects

WHY THIS EXISTS
---------------
read_fbx.py composes each Model's node transforms, which is everything a rigid
prop needs - the turrets are rigid, and it served them. A CHARACTER is not
rigid. Its mesh on disk is the undeformed BIND SHAPE and the pose it is meant to
be seen in lives in the SKELETON: each bone's own Lcl transform, with the mesh
following through per-vertex weights. Read such a file without skinning and you
get the bind pose - arms out, a scarecrow - and anything parented to a hand
(a weapon) floats where the POSED hand would have been, because its node chain
DOES get composed. That mismatch is the tell.

The samurai pack is exactly this: 149 Models of which ~147 are bones, one Skin,
103 Clusters, a bind pose, and ZERO animation curves - so the bones' current
transforms ARE the intended pose, and applying the skin is all that is needed.

THE MATHS, which is standard linear blend skinning:

    v_world = SUM_i  w_i * ( BoneGlobalNow_i @ TransformLink_i^-1 @ MeshWorld ) @ v_local

  * `MeshWorld`      - the mesh Model's own composed world transform. The FBX
    SDK's formula uses the Cluster's `Transform` here, documented as the mesh's
    global transform at bind time. IN THIS EXPORT IT IS NOT: its translation is
    (0, -109.2, -10.5) where the mesh node's own world is (0, -4.05, 0), and
    using it throws the mesh 115 units on average and puts the bbox at
    y -33.9..220.7. Composing the mesh node instead gives a mean displacement of
    6.3 and y -0.2..189.8, which is the bind shape with the scene's pose on it.
    Measured both ways; `Transform` is read and ignored.
  * `TransformLink` (on the Cluster) - the BONE's global transform when bound
  * `BoneGlobalNow`  - that bone's global transform in the scene as it stands
  Bind pose and current pose equal => the bracket is identity => nothing moves,
  which is the correct behaviour for a file that really is in its bind pose.

ONE TRAP, and it costs an afternoon if missed: an FBX stores a matrix as 16
numbers with the TRANSLATION IN THE LAST ROW (row-vector convention, v' = v*M),
while read_fbx.py - and everything else here - uses column vectors (v' = M*v).
Every matrix read off a Cluster is therefore TRANSPOSED on the way in. Read it
untransposed and the translation silently lands in the projection row, which
does not throw: it just quietly scatters the mesh.
"""
import argparse, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from read_fbx import parse, _props70, _matrix, _tris, read_fbx
from fbx_anim import read_curves, pose_props


# A BODY REGION per vertex, from the skin weights. The pack's six materials do
# not line up with the parts we need: `top_mat` is the HELMET AND THE ARMS at
# once, so one role per material cannot make the helmet dark and the forearms
# glow, which is the one split this model actually needs (its emissive map lights
# only the forearms and the blade edge). The weights already know: every vertex
# names its dominant bone, so the bones are grouped into regions and the region
# is carried alongside the material. `top_mat@head` and `top_mat@forearm` are
# then two different things, and the recipe can role them apart.
# BODY REGIONS, matched against bone names CASE-INSENSITIVELY and across more
# than one naming convention. The samurai is a Character Creator rig
# (`CC_Base_L_Thigh`, `CC_Base_R_Hand`); the droid is an MMD-derived one and
# spells the same joints `l_thigh`, `l_wrist`, `l_clav`, `spineA`. Matching
# case-sensitively on the CC spellings alone sent EVERY droid bone to the
# `torso` fallback, which silently collapses the whole figure into one region
# and throws away the only lever a 3-material pack has for role contrast.
REGIONS = [
    ('head',     ('head', 'neck', 'jaw', 'eye')),
    ('hand',     ('hand', 'wrist', 'index', 'mid1', 'mid2', 'mid3',
                  'ring', 'pinky', 'thumb', 'finmid', 'carpal')),
    ('forearm',  ('forearm', 'elbow')),
    ('upperarm', ('upperarm', 'clav', 'shoulder')),
    ('leg',      ('thigh', 'calf', 'foot', 'toe', 'knee', 'ankle', 'ball', 'shin')),
    ('pelvis',   ('pelvis', 'hip')),
    ('torso',    ('spine', 'breast', 'rib', 'waist', 'chest')),
]


def region_of(bone):
    b = (bone or '').lower()
    # Character Creator's `*ShareBone` helpers blend two regions and own very
    # few vertices; `CC_Base_L_ElbowShareBone` would be caught by the `elbow`
    # key that the droid's rig needs and would move a sliver of the SHIPPED
    # samurai's arm out of `top_mat@torso` (shadowed) into `top_mat@forearm`
    # (lamp). They keep the torso fallback they have always had.
    if 'share' in b:
        return 'torso'
    for name, keys in REGIONS:
        if any(k in b for k in keys): return name
    return 'torso'


def rot_between(a, b):
    """the minimal rotation taking unit vector a onto unit vector b"""
    v = np.cross(a, b); si = np.linalg.norm(v); co = float(np.dot(a, b))
    if si < 1e-9:
        return np.eye(3) if co > 0 else -np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx * ((1 - co) / (si * si))


def _m16(node):
    """a Cluster's 16-float matrix, transposed into column-vector convention"""
    return np.asarray(node.props[0], dtype=np.float64).reshape(4, 4).T


def bone_world(path_root_models_parent, name):
    """the world transform of a named bone, for attaching props to it"""
    models, parent, matrix = path_root_models_parent
    mid = next((k for k, v in models.items() if v[0] == name), None)
    return None if mid is None else matrix(mid)


def skinned_objects(path, verbose=True, attach=None, stance=1.0, plumb=0.0,
                    at_time=None):
    """-> [{'name','verts','faces','mat','uv'}] with the skin applied.

    `at_time` samples the pack's ANIMATION at that many seconds instead of
    using the bones as they stand. A pack with no curves ignores it."""
    root, _ = parse(path)
    curves, duration = read_curves(root) if at_time is not None else ({}, 0.0)
    if at_time is not None and verbose:
        print('  animation %s  (%.2fs, %d animated bones)'
              % ('at %.3fs' % at_time if curves else 'ABSENT - static pose',
                 duration, len(curves)))
    objects, conns = root.find('Objects'), root.find('Connections')
    models, geos, clusters, skins = {}, {}, {}, set()
    for n in objects.kids:
        if not n.props or not isinstance(n.props[0], int):
            continue
        oid = n.props[0]
        nm = n.props[1].split('\x00')[0] if len(n.props) > 1 and isinstance(n.props[1], str) else ''
        if n.name == 'Model':
            models[oid] = (nm, n)
        elif n.name == 'Geometry':
            geos[oid] = (nm, n)
        elif n.name == 'Deformer' and len(n.props) > 2:
            if 'Cluster' in str(n.props[2]):
                clusters[oid] = (nm, n)
            elif 'Skin' in str(n.props[2]):
                skins.add(oid)

    # CONNECTIONS, AND THE TRAP IN THEM. A bone Model is the SOURCE of two
    # different OO connections: one to its PARENT BONE (the skeleton hierarchy)
    # and one to the CLUSTER it drives. Keeping a single child->parent dict lets
    # the cluster link overwrite the parent-bone link, and the skeleton silently
    # flattens - every bone becomes its own root, every world() is just its local
    # matrix, and the mesh is flung across the scene. So each relation is read
    # into its own map, by what the two ends ARE.
    node_parent, cluster_bone, cluster_skin, skin_geo, geo_model = {}, {}, {}, {}, {}
    for c in (conns.findall('C') if conns is not None else []):
        if len(c.props) < 3 or c.props[0] != 'OO': continue
        a, b = c.props[1], c.props[2]
        if a in models and b in models:     node_parent[a] = b
        elif a in models and b in clusters: cluster_bone[b] = a
        elif a in clusters and b in skins:  cluster_skin[a] = b
        elif a in skins and b in geos:      skin_geo[a] = b
        elif a in geos and b in models:     geo_model[a] = b
    parent_of = node_parent

    def _localprops(mid):
        p = _props70(models[mid][1])
        return pose_props(p, curves.get(mid), at_time) if curves else p

    cache = {}
    def world(mid, seen=()):
        if mid in cache: return cache[mid]
        if mid not in models or mid in seen: return np.eye(4)
        M = _matrix(_localprops(mid))
        p = parent_of.get(mid)
        out = (world(p, seen + (mid,)) @ M) if p in models else M
        cache[mid] = out
        return out

    # geometry id -> its clusters, via  Cluster -> Skin -> Geometry
    geo_clusters = {}
    for cid in clusters:
        gid = skin_geo.get(cluster_skin.get(cid))
        if gid in geos: geo_clusters.setdefault(gid, []).append(cid)

    out = []
    base = {o['name']: o for o in read_fbx(path)[0]}     # fallback + uv/mat/faces
    for gid, (gname, geo) in geos.items():
        vnode, pnode = geo.find('Vertices'), geo.find('PolygonVertexIndex')
        if vnode is None or pnode is None: continue
        raw = np.asarray(vnode.props[0], dtype=np.float64).reshape(-1, 3)
        mid = geo_model.get(gid)
        name = (models.get(mid, (gname, None))[0] or gname or 'geometry%d' % gid)
        cl = geo_clusters.get(gid, [])
        if not cl:
            if verbose: print('  %-12s no skin - node transforms only' % name)
            o = base.get(name)
            if o is not None: o['region'] = None
            out.append(o); continue

        meshworld = (world(mid) @ _matrix(_props70(models[mid][1]), geometric=True)
                     if mid in models else np.eye(4))
        acc = np.zeros_like(raw); wsum = np.zeros(len(raw))
        best = np.zeros(len(raw)); owner = np.full(len(raw), -1)
        used = 0
        for cid in cl:
            cname, cnode = clusters[cid]
            kids = {k.name: k for k in cnode.kids}
            if 'Indexes' not in kids or 'Weights' not in kids: continue
            idx = np.asarray(kids['Indexes'].props[0], dtype=np.int64)
            w = np.asarray(kids['Weights'].props[0], dtype=np.float64)
            bone = cluster_bone.get(cid)
            if bone is None: continue
            M = world(bone) @ np.linalg.inv(_m16(kids['TransformLink'])) @ meshworld
            ok = (idx >= 0) & (idx < len(raw))
            idx, w = idx[ok], w[ok]
            v = raw[idx] @ M[:3, :3].T + M[:3, 3]
            np.add.at(acc, idx, v * w[:, None])
            np.add.at(wsum, idx, w)
            up = w > best[idx]                      # remember each vertex's dominant bone
            owner[idx[up]] = bone; best[idx[up]] = w[up]
            used += 1
        loose = wsum < 1e-6
        V = np.where(loose[:, None], raw, acc / np.maximum(wsum, 1e-9)[:, None])
        if loose.any():                                   # unweighted: node transform
            T = world(mid) @ _matrix(_props70(models[mid][1]), geometric=True)
            V[loose] = raw[loose] @ T[:3, :3].T + T[:3, 3]
        if verbose:
            print('  %-12s %d clusters, %d verts skinned, %d loose, moved %.1f avg'
                  % (name, used, (~loose).sum(), loose.sum(),
                     np.linalg.norm(V[~loose] - raw[~loose], axis=1).mean() if (~loose).any() else 0))
        b = base.get(name)
        reg = np.array([region_of(models[o][0]) if o >= 0 else 'torso' for o in owner])
        out.append({'name': name, 'verts': V, 'faces': b['faces'], 'mat': b['mat'],
                    'uv': b['uv'], 'region': reg})
    out = [o for o in out if o]

    # PLUMB THE SHINS. Scaling the stance narrows the whole leg and keeps its
    # TAPER, and the taper was the actual complaint: measured on the raw model,
    # the feet sit 75.8 source units apart, the knees 44.9 and the hips 34.5, so
    # he stands in an A. Shrinking that A just gives a smaller A. This instead
    # removes the splay BELOW THE KNEE - least squares on each leg's lateral
    # drift against height, then subtract it - so the shin runs plumb and the
    # feet land under the knees, which is what a walk cycle expects to swing.
    # The knee is where the game's rig puts it: FOE_RIG.KNEE_Z / height, 6.5/22,
    # which on this 189.8-unit figure is y = 56. 1.0 is fully vertical.
    if plumb:
        for o in out:
            reg = o.get('region')
            if reg is None: continue
            V = o['verts']; leg = reg == 'leg'
            if leg.sum() < 50: continue
            top = V[leg, 1].max()
            yk = (6.5/22.0) * V[:, 1].max()          # the rig's knee, in model units
            mid = float(np.median(V[leg & (V[:, 1] > yk), 0]))
            for sign in (+1, -1):
                m = leg & (V[:, 1] < yk) & (np.sign(V[:, 0] - mid) == sign)
                if m.sum() < 30: continue
                y, x = V[m, 1], V[m, 0]
                b = np.polyfit(y, x, 1)[0]            # lateral drift per unit height
                V[m, 0] = x - plumb*b*(y - yk)
                if verbose:
                    print('  plumb    %s leg: removed %+.3f x/y of splay over %d verts'
                          % ('+' if sign > 0 else '-', b, int(m.sum())))

    # STANCE. The pack stands him with his feet 65.6 source units apart, which on
    # a 193-tall figure is a wide planted brace - right for a hero shot, wrong
    # for a walk cycle, where the rig swings the legs on top of it and he ends
    # up waddling. `stance` scales each leg's lateral offset about the midline
    # between them (measured, not assumed: the two clusters of leg vertices
    # below the knee). It ramps in from the hip so the pelvis is not sheared.
    if stance and stance != 1.0:
        for o in out:
            reg = o.get('region')
            if reg is None: continue
            V = o['verts']; leg = reg == 'leg'
            if not leg.any(): continue
            low = leg & (V[:, 1] < 40)
            x = V[low, 0]
            a, b = x[x > x.mean()], x[x <= x.mean()]
            mid = (a.mean() + b.mean())/2 if len(a) and len(b) else 0.0
            hip = V[leg, 1].max()
            t = np.clip((hip - V[:, 1])/max(1e-6, hip*0.45), 0, 1)   # 0 at the hip, 1 below it
            w = (t*t*(3 - 2*t)) * leg
            V[:, 0] = V[:, 0] + (mid + (V[:, 0] - mid)*stance - V[:, 0])*w
            if verbose:
                print('  stance   x%.2f about the leg midline x=%+.2f (%d verts)'
                      % (stance, mid, int((w > 0.01).sum())))

    # ATTACH a loose prop into a HAND. The katana is not parented to anything in
    # this pack - its chain is just `katana`, a root object - so skinning the
    # body cannot carry it. Translating its grip to the wrist centre gets close
    # but reads wrong at any distance: the handle ends up BESIDE the curled
    # fingers rather than running through them, because a fist is a tunnel and a
    # wrist is a point.
    #
    # So the hand is measured, not approximated. The finger bones give both
    # things a held rod needs:
    #   * the TUNNEL AXIS - the knuckle line, index1 -> pinky1, which is the
    #     direction a gripped shaft actually lies along;
    #   * the TUNNEL CENTRE - between the knuckles, the curled phalanges and the
    #     thumb, which is where the shaft's centre sits.
    # The prop's own principal axis is turned onto that axis by the minimal
    # rotation (so whatever roll it was authored with survives) and its grip
    # point - 15% along its length, inside the tsuka rather than at the butt -
    # is put on the tunnel centre. Measured here: 25.9 degrees out.
    for spec in (attach or []):
        obj, bone = spec.split(':')
        o = next((x for x in out if x['name'] == obj), None)
        if o is None or not any(v[0] == bone for v in models.values()):
            if verbose: print('  attach %s -> %s: not found' % (obj, bone))
            continue
        side = '_R_' if '_R_' in bone else '_L_'
        pre = bone.split(side)[0] + side
        def bw(nm):
            mid = next((k for k, v in models.items() if v[0] == nm), None)
            return None if mid is None else world(mid)[:3, 3]
        fing = lambda j: [bw(pre + f + j) for f in ('Index', 'Mid', 'Ring', 'Pinky')]
        p1, p2, p3 = fing('1'), fing('2'), fing('3')
        thumb = bw(pre + 'Thumb2')
        if any(x is None for x in p1 + p2) or thumb is None:
            centre, axis = bw(bone), None                 # no fingers: wrist only
        else:
            P1, P2, P3 = np.stack(p1), np.stack(p2), np.stack([x for x in p3 if x is not None])
            axis = P1[0] - P1[3]; axis = axis / np.linalg.norm(axis)
            centre = 0.5*((P1.mean(0) + P2.mean(0) + P3.mean(0))/3) + 0.5*((P1.mean(0) + thumb)/2)
        V = o['verts']; c = V.mean(0)
        ax = np.linalg.svd(V - c, full_matrices=False)[2][0]
        t = (V - c) @ ax
        if np.quantile(t, 0.08) > 0: ax, t = -ax, -t      # point the butt at t_min
        grip = c + ax * (t.min() + 0.15 * (t.max() - t.min()))
        if axis is not None:
            if float(ax @ axis) < 0: axis = -axis         # keep the blade pointing out
            R = rot_between(ax, axis)
            V = (V - grip) @ R.T + grip
            deg = math.degrees(math.acos(max(-1, min(1, float(ax @ axis)))))
        else:
            deg = 0.0
        o['verts'] = V + (centre - grip)
        if verbose:
            print('  attach %-8s -> %-16s turned %.1f deg, moved %.1f onto the grip tunnel'
                  % (obj, bone, deg, float(np.linalg.norm(centre - grip))))
    return out


def bake_colors(objs, texdir, emissive=0.85, verbose=True):
    """Sample each face corner's BaseColor (plus Emissive) through its UV.

    Flat per-material colours cannot describe these maps: `armor_mat` is dark
    lacquer AND gold trim in one texture, so any single value is a compromise
    that makes the trim muddy or the lacquer orange. Sampling the real map per
    corner just shows what the model looks like. Emissive is ADDED rather than
    replacing the base, because the glow on this pack sits over dark armour -
    using the emissive alone turns the forearms into lime.
    """
    from PIL import Image
    tex = {}
    for f in os.listdir(texdir):
        for kind in ('BaseColor', 'Emissive'):
            if '_%s.' % kind in f:
                # The texture's STEM, i.e. the name with `_BaseColor.jpg` taken
                # off: `armor_mat_BaseColor.jpeg` -> `armor_mat`,
                # `DROID_Body_BaseColor.jpg` -> `DROID_Body`. This used to be
                # `f.split('_mat_')[0] + '_mat'`, which encoded the SAMURAI's
                # naming and nothing else. A pack that does not spell its maps
                # that way produced a key like `DROID_Body_BaseColor.jpg_mat`,
                # matched no material, hit the `continue` below and left every
                # vertex on the 150.0 fallback - a uniform mid-grey model with
                # ZERO colour spread, and not one word of warning. Hence also
                # the unmatched-material report at the end of this function.
                stem = f[:f.index('_%s.' % kind)]
                im = Image.open(os.path.join(texdir, f)).convert('RGB')
                if max(im.size) > 1024: im.thumbnail((1024, 1024))
                tex[(stem, kind)] = np.asarray(im).astype(np.float32)
    if verbose: print('  textures: %s' % ', '.join(sorted({k[0] for k in tex})))

    stems = sorted({k[0] for k in tex})

    def stem_for(m):
        """the texture stem a material name refers to.

        Packs label the two ends differently: the samurai's material `armor_mat`
        has `armor_mat_BaseColor`, the droid's material `Body` has
        `DROID_Body_BaseColor` - the same part, with the pack's name bolted on.
        Exact first, then the stem's trailing token, then any stem ending in the
        material name, all case-insensitively."""
        if not m: return None
        for st in stems:
            if st == m: return st
        ml = m.lower()
        for st in stems:
            if st.lower().rsplit('_', 1)[-1] == ml: return st
        for st in stems:
            if st.lower().endswith(ml): return st
        return None

    missed = set()
    for o in objs:
        uv = o.get('uv')
        F = o['faces']
        col = np.full((len(F), 3, 3), 150.0, np.float32)
        mats = [m or '' for m in o['mat']]
        if uv is not None:
            for m in sorted(set(mats)):
                st = stem_for(m)
                base = tex.get((st, 'BaseColor')) if st else None
                if base is None:
                    if o['name'] == 'katana': base = tex.get(('weapon_mat', 'BaseColor'))
                    if base is None:
                        missed.add('%s/%s' % (o['name'], m) if m else o['name'])
                        continue
                sel = np.array([x == m for x in mats])
                if o['name'] == 'katana': sel = np.ones(len(F), bool)
                h, w = base.shape[:2]
                u = np.clip(uv[sel][..., 0], 0, 1); v = np.clip(1 - uv[sel][..., 1], 0, 1)
                xi = np.clip((u*(w-1)).astype(int), 0, w-1); yi = np.clip((v*(h-1)).astype(int), 0, h-1)
                c = base[yi, xi]
                ek = ('weapon_mat', 'Emissive') if o['name'] == 'katana' else (st, 'Emissive')
                em = tex.get(ek)          # `or` on arrays is ambiguous: index, do not fall through
                if em is not None:
                    eh, ew = em.shape[:2]
                    xe = np.clip((u*(ew-1)).astype(int), 0, ew-1); ye = np.clip((v*(eh-1)).astype(int), 0, eh-1)
                    c = np.clip(c + em[ye, xe]*emissive, 0, 255)
                col[sel] = c
        o['vcol'] = col
    if missed and verbose:
        print('  WARNING: no BaseColor for %d material(s) - left flat grey: %s'
              % (len(missed), ', '.join(sorted(missed))))
    return objs


def write_obj(objs, path, regions=False):
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    n = 0; ntri = 0; groups = 0
    with open(path, 'w') as f:
        f.write('# made by tools/fbx_skin.py - skin applied, one object per material\n')
        f.write('mtllib %s\n' % os.path.basename(os.path.splitext(path)[0] + '.mtl'))
        for o in objs:
            mats = np.array([m or 'unnamed' for m in o['mat']])
            reg = o.get('region')
            # a face's region is its first corner's; a triangle spanning two
            # regions has to land in one and the seam is one triangle wide
            freg = (reg[o['faces'][:, 0]] if reg is not None
                    else np.full(len(o['faces']), ''))
            keys = sorted(set(zip(mats, freg))) if regions else [(m, '') for m in sorted(set(mats))]
            for m, r in keys:
                sel = (mats == m) & (freg == r) if regions else (mats == m)
                if not sel.any(): continue
                nm = m if len(set(mats)) > 1 or o['name'] != m else o['name']
                if o['name'] == 'katana': nm = 'katana'
                elif regions and r: nm = '%s@%s' % (m, r)
                F = o['faces'][sel]
                used, inv = np.unique(F, return_inverse=True)
                f.write('\no %s\nusemtl %s\n' % (nm, nm))
                vc = o.get('vcol')
                if vc is None:
                    for (x, y, z) in o['verts'][used]:
                        f.write('v %.4f %.4f %.4f\n' % (x, y, z))
                else:
                    # average each vertex's corner colours, then emit x y z r g b
                    acc = np.zeros((len(o['verts']), 3)); cnt = np.zeros(len(o['verts']))
                    np.add.at(acc, F.ravel(), vc[sel].reshape(-1, 3) if len(vc) == len(o['faces']) else 0)
                    np.add.at(cnt, F.ravel(), 1)
                    cc = acc / np.maximum(cnt, 1)[:, None] / 255.0
                    for i, (x, y, z) in zip(used, o['verts'][used]):
                        r, g, b = cc[i]
                        f.write('v %.4f %.4f %.4f %.4f %.4f %.4f\n' % (x, y, z, r, g, b))
                for t in inv.reshape(-1, 3):
                    f.write('f %d %d %d\n' % (n+t[0]+1, n+t[1]+1, n+t[2]+1))
                n += len(used); ntri += len(F); groups += 1
    return groups, n, ntri


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('fbx'); ap.add_argument('-o', '--out', required=True)
    ap.add_argument('--bake', default=None, metavar='TEXDIR',
                    help='sample BaseColor/Emissive through the UVs into vertex colours')
    ap.add_argument('--plumb', type=float, default=0.0,
                    help='straighten the shins below the knee (1.0 = feet directly under the knees)')
    ap.add_argument('--stance', type=float, default=1.0,
                    help='scale the legs apart/together about their own midline (0.8 = 20%% closer)')
    ap.add_argument('--regions', action='store_true',
                    help='split each material by body region (top_mat@head, top_mat@forearm ...)')
    ap.add_argument('--attach', action='append', default=[],
                    help='OBJECT:BONE - nudge a loose prop onto a bone, e.g. katana:CC_Base_R_Hand')
    ap.add_argument('--at-time', type=float, default=None, metavar='SECONDS',
                    help="sample the pack's animation at this time instead of the bind pose")
    a = ap.parse_args()
    print('skinning %s' % os.path.basename(a.fbx))
    objs = skinned_objects(a.fbx, attach=a.attach, stance=a.stance, plumb=a.plumb,
                           at_time=a.at_time)
    if a.bake: bake_colors(objs, a.bake)
    g, v, t = write_obj(objs, a.out, regions=a.regions)
    allv = np.concatenate([o['verts'] for o in objs])
    lo, hi = allv.min(0), allv.max(0)
    print('wrote %s  (%d groups, %d verts, %d tris)' % (a.out, g, v, t))
    print('bbox  x %.1f..%.1f   y %.1f..%.1f   z %.1f..%.1f' % (lo[0],hi[0],lo[1],hi[1],lo[2],hi[2]))
