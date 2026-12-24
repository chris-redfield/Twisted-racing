#!/usr/bin/env python3
"""
fbx_anim.py - evaluate an FBX's ANIMATION CURVES, so a pack that ships with a
motion on it can be sampled at a chosen time instead of only in its bind pose.

WHY THIS EXISTS
---------------
fbx_skin.py applies the skin using each bone's STATIC `Lcl *` properties, which
is correct for a pack whose pose lives in the skeleton and that carries no
curves - the samurai, 149 Models and ZERO AnimationCurves, where the bones as
they stand ARE the intended pose.

A pack with curves is the other case. Its static `Lcl *` are the BIND pose (the
droid: 179 bones, 1630 curves, and skinning it statically reports "moved 0.0
avg" - a T-pose scarecrow 266 units wide and 218 tall). The pose you actually
want is a function of time, held in the curves, and nothing on the node tells
you so. Read only the static props and you silently get the scarecrow.

THE CONNECTION CHAIN, which is the fiddly part:

    AnimationCurve  --OP("d|X")-->  AnimationCurveNode  --OP("Lcl Rotation")-->  Model

So a curve does not name its bone or its property. The curve's OP gives the
CHANNEL (d|X / d|Y / d|Z) and names the curve node; the curve node's OP gives
the PROPERTY and names the Model. Both hops are needed, and both are OP, not
OO - the OO edge from a curve node also exists but points at the AnimationLayer
and tells you nothing about the target.

TIME. KeyTime is in FBX's integer time unit, 46_186_158_000 per second (the
lowest common multiple of the standard frame rates, so every rate lands on an
integer). Values are interpolated linearly between keys; a motion baked at
60 fps - which is what a retargeted MMD take is - has a key on every frame, so
linear is exact at frame times and harmless between them.
"""

import numpy as np

KTIME = 46186158000.0          # FBX time units per second

ANIMATED = ('Lcl Translation', 'Lcl Rotation', 'Lcl Scaling')


def _dec(x):
    return x.decode('utf8', 'replace') if isinstance(x, bytes) else str(x)


def read_curves(root):
    """-> ({model_id: {prop: {chan: (times, values)}}}, duration_seconds)

    Empty dict if the pack carries no animation, which is the samurai's case
    and the signal to leave fbx_skin's static path alone."""
    objects, conns = root.find('Objects'), root.find('Connections')
    if objects is None or conns is None:
        return {}, 0.0

    byid, kind = {}, {}
    for n in objects.kids:
        if n.props and isinstance(n.props[0], int):
            byid[n.props[0]] = n
            kind[n.props[0]] = n.name

    # both OP hops, kept apart by what the SOURCE is
    curve_of = {}       # curve id   -> (curvenode id, channel)
    target_of = {}      # curvenode id -> (model id, property)
    for c in conns.findall('C'):
        if len(c.props) < 4 or _dec(c.props[0]) != 'OP':
            continue
        src, dst, prop = c.props[1], c.props[2], _dec(c.props[3])
        k = kind.get(src)
        if k == 'AnimationCurve':
            curve_of[src] = (dst, prop.split('|')[-1])
        elif k == 'AnimationCurveNode':
            target_of[src] = (dst, prop)

    out, dur = {}, 0.0
    for cid, (acn, chan) in curve_of.items():
        tgt = target_of.get(acn)
        if tgt is None:
            continue
        mid, prop = tgt
        if kind.get(mid) != 'Model' or prop not in ANIMATED:
            continue
        node = byid[cid]
        kt, kv = node.find('KeyTime'), node.find('KeyValueFloat')
        if kt is None or kv is None or not kt.props or not kv.props:
            continue
        t = np.asarray(kt.props[0], dtype=np.float64) / KTIME
        v = np.asarray(kv.props[0], dtype=np.float64)
        if len(t) == 0 or len(t) != len(v):
            continue
        out.setdefault(mid, {}).setdefault(prop, {})[chan] = (t, v)
        dur = max(dur, float(t[-1]))
    return out, dur


def pose_props(props, anim, t):
    """A node's props70 dict with its animated `Lcl *` replaced at time `t`.

    Only channels that actually have a curve are touched: a bone animated in Y
    alone keeps its static X and Z, which is what the exporter intended."""
    if not anim:
        return props
    out = None
    for prop, chans in anim.items():
        base = list(props.get(prop, []))
        d = 1.0 if prop == 'Lcl Scaling' else 0.0
        while len(base) < 3:
            base.append(d)
        base = [float(x) for x in base[:3]]
        for chan, (ts, vs) in chans.items():
            i = 'XYZ'.find(chan.upper()[-1])
            if i < 0:
                continue
            base[i] = float(np.interp(t, ts, vs))
        if out is None:
            out = dict(props)
        out[prop] = base
    return props if out is None else out
