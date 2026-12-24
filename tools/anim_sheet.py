#!/usr/bin/env python3
"""
anim_sheet.py - render an FBX's ANIMATION as a sprite sheet plus a little HTML
player, so a motion in a pack can actually be WATCHED before anything is carved.

    python3 tools/anim_sheet.py model.fbx -o .shots/droid-anim \
            --start 0 --period 1.167 --frames 16 --yaws 8

A desk check, like obj_preview.py - NOT part of the game.

WHY A SHEET AND NOT A MODEL VIEWER
----------------------------------
The mesh is 36,837 triangles and a cycle is 16 frames, so shipping geometry to
the browser means ~590k triangles and a renderer to go with it. The frames are
pre-rendered here instead and the page just steps a background-position, which
is the same trick the game's own foe sheets use: one PNG, `cell` by `cell`,
indexed by (frame, yaw).

FIXED FRAMING, which is the part that is easy to get wrong. obj_preview.py fits
each model to its own bounding box, which is right for one still and WRONG for
a sequence - a walk's bbox breathes as the legs scissor, so per-frame fitting
makes the figure pulse and slide while you are trying to judge the gait. The
centre, the scale and the ground line here are measured ONCE over every frame
of the sequence and then held, so the only thing that moves is the character.
"""

import argparse
import math
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fbx_skin import skinned_objects, bake_colors                 # noqa: E402

LIGHT = np.array([-0.42, -0.58, 0.70])
LIGHT /= np.linalg.norm(LIGHT)


def render(T, C, cell, ctr, H, yaw):
    """One cell: triangles T (n,3,3) with colours C (n,3), painter's order."""
    c, s = math.cos(yaw), math.sin(yaw)
    P = T - ctr
    X = P[:, :, 0]*c - P[:, :, 1]*s
    D = P[:, :, 0]*s + P[:, :, 1]*c
    Z = P[:, :, 2]
    n = np.cross(np.stack([X[:, 1]-X[:, 0], D[:, 1]-D[:, 0], Z[:, 1]-Z[:, 0]], 1),
                 np.stack([X[:, 2]-X[:, 0], D[:, 2]-D[:, 0], Z[:, 2]-Z[:, 0]], 1))
    nl = np.linalg.norm(n, axis=1)
    nl[nl == 0] = 1
    n /= nl[:, None]
    sh = (0.50 + 0.50*np.clip(n @ LIGHT, 0, 1))[:, None]
    sc = cell*0.90/H
    sx = cell/2 + X*sc
    sy = cell*0.96 - Z*sc
    px = np.zeros((cell, cell, 3), np.float32)
    zb = np.full((cell, cell), -1e9, np.float32)
    for t in np.argsort(D.mean(axis=1)):
        ax, ay, bx, by, cx, cy = sx[t, 0], sy[t, 0], sx[t, 1], sy[t, 1], sx[t, 2], sy[t, 2]
        x0, x1 = int(max(0, min(ax, bx, cx))), int(min(cell-1, max(ax, bx, cx)+1))
        y0, y1 = int(max(0, min(ay, by, cy))), int(min(cell-1, max(ay, by, cy)+1))
        if x1 < x0 or y1 < y0:
            continue
        den = (by-cy)*(ax-cx) + (cx-bx)*(ay-cy)
        if abs(den) < 1e-9:
            continue
        XX, YY = np.meshgrid(np.arange(x0, x1+1)+0.5, np.arange(y0, y1+1)+0.5)
        w0 = ((by-cy)*(XX-cx) + (cx-bx)*(YY-cy))/den
        w1 = ((cy-ay)*(XX-cx) + (ax-cx)*(YY-cy))/den
        w2 = 1 - w0 - w1
        m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
        if not m.any():
            continue
        z = w0*D[t, 0] + w1*D[t, 1] + w2*D[t, 2]
        sub = zb[y0:y1+1, x0:x1+1]
        hit = m & (z > sub)
        sub[hit] = z[hit]
        px[y0:y1+1, x0:x1+1][hit] = np.clip(C[t]*sh[t], 0, 255)
    return Image.fromarray(px.astype(np.uint8))


PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>%(title)s</title>
<style>
 body{background:#0b0810;color:#cfc8d8;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;
      margin:0;padding:18px 22px}
 h1{font-size:15px;font-weight:600;margin:0 0 2px;color:#efe9f6}
 .sub{color:#7d7490;margin-bottom:14px}
 .wrap{display:flex;gap:26px;align-items:flex-start;flex-wrap:wrap}
 #stage{width:%(cell)dpx;height:%(cell)dpx;background-image:url('%(png)s');
        background-repeat:no-repeat;image-rendering:pixelated;
        border:1px solid #241d2e;border-radius:4px}
 .panel{min-width:290px}
 label{display:block;margin:12px 0 3px;color:#9c93ad}
 input[type=range]{width:100%%}
 button{background:#1d1726;color:#cfc8d8;border:1px solid #3a3048;border-radius:4px;
        padding:5px 13px;font:inherit;cursor:pointer}
 button:hover{background:#271f33}
 b{color:#d9a5ff;font-weight:600}
 table{border-collapse:collapse;margin-top:16px;font-size:12px}
 td{padding:2px 14px 2px 0;color:#9c93ad}
 td:first-child{color:#6f667f}
</style></head><body>
<h1>%(title)s</h1>
<div class="sub">%(sub)s</div>
<div class="wrap">
  <div id="stage"></div>
  <div class="panel">
    <button id="play">pause</button>
    <label>frame <b id="fl">0</b> / %(frames)d &nbsp; (t = <b id="tl">0.000</b>s)</label>
    <input type="range" id="f" min="0" max="%(fmax)d" value="0">
    <label>yaw <b id="yl">0</b>&deg;</label>
    <input type="range" id="y" min="0" max="%(ymax)d" value="0">
    <label>speed <b id="sl">1.00</b>&times;</label>
    <input type="range" id="s" min="5" max="200" value="100">
    <table>
      <tr><td>source</td><td>%(src)s</td></tr>
      <tr><td>cycle</td><td>%(period).3f s &nbsp;(%(start).3f s &rarr; %(stop).3f s)</td></tr>
      <tr><td>frames</td><td>%(frames)d &nbsp;(%(fps).1f fps at 1&times;)</td></tr>
      <tr><td>yaws</td><td>%(yaws)d</td></tr>
      <tr><td>triangles</td><td>%(tris)s</td></tr>
    </table>
  </div>
</div>
<script>
const CELL=%(cell)d, F=%(frames)d, Y=%(yaws)d, PERIOD=%(period)f;
const stage=document.getElementById('stage');
let frame=0, yaw=0, speed=1, playing=true, acc=0, last=performance.now();
function draw(){
  stage.style.backgroundPosition = (-yaw*CELL)+'px '+(-frame*CELL)+'px';
  document.getElementById('fl').textContent=frame;
  document.getElementById('tl').textContent=(frame/F*PERIOD).toFixed(3);
  document.getElementById('yl').textContent=Math.round(yaw/Y*360);
  document.getElementById('f').value=frame;
}
function tick(now){
  const dt=(now-last)/1000; last=now;
  if(playing){
    acc += dt*speed;
    const step=PERIOD/F;
    while(acc>=step){ acc-=step; frame=(frame+1)%%F; }
    draw();
  }
  requestAnimationFrame(tick);
}
document.getElementById('play').onclick=e=>{
  playing=!playing; e.target.textContent=playing?'pause':'play';
};
document.getElementById('f').oninput=e=>{ frame=+e.target.value; playing=false;
  document.getElementById('play').textContent='play'; draw(); };
document.getElementById('y').oninput=e=>{ yaw=+e.target.value; draw(); };
document.getElementById('s').oninput=e=>{ speed=+e.target.value/100;
  document.getElementById('sl').textContent=speed.toFixed(2); };
draw(); requestAnimationFrame(tick);
</script></body></html>
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('fbx')
    ap.add_argument('-o', '--out', required=True,
                    help='output stem; writes STEM.png and STEM.html')
    ap.add_argument('--start', type=float, default=0.0)
    ap.add_argument('--period', type=float, required=True,
                    help='seconds of animation the sheet covers (one cycle)')
    ap.add_argument('--frames', type=int, default=16)
    ap.add_argument('--yaws', type=int, default=8)
    ap.add_argument('--cell', type=int, default=200)
    ap.add_argument('--bake', default=None, metavar='TEXDIR')
    ap.add_argument('--up', default='z', choices=['y', 'z'])
    ap.add_argument('--title', default=None)
    a = ap.parse_args()

    times = [a.start + i*a.period/a.frames for i in range(a.frames)]
    print('posing %d frames, %.3f..%.3fs' % (a.frames, times[0], times[-1]))

    poses = []
    for i, t in enumerate(times):
        objs = skinned_objects(a.fbx, verbose=False, at_time=t)
        if a.bake:
            bake_colors(objs, a.bake, verbose=(i == 0))
        V = np.concatenate([o['verts'] for o in objs])
        tris, cols, off = [], [], 0
        for o in objs:
            f = np.asarray(o['faces'], dtype=np.int64)
            tris.append(f + off)
            vc = o.get('vcol')
            cols.append(vc.mean(axis=1) if vc is not None
                        else np.full((len(f), 3), 170.0, np.float32))
            off += len(o['verts'])
        tris = np.concatenate(tris)
        cols = np.concatenate(cols)
        if a.up == 'y':
            V = V[:, [0, 2, 1]]
            V[:, 1] *= -1
        poses.append((V[tris], cols))
        print('  frame %2d  t=%.3fs  %d tris' % (i, t, len(tris)))

    # FIXED framing over the whole sequence - see the module docstring
    allv = np.concatenate([p[0].reshape(-1, 3) for p in poses])
    lo, hi = allv.min(0), allv.max(0)
    ctr = np.array([(lo[0]+hi[0])/2, (lo[1]+hi[1])/2, 0.0])
    H = hi[2] - lo[2]
    print('fixed framing: centre (%.1f, %.1f)  height %.1f' % (ctr[0], ctr[1], H))

    sheet = Image.new('RGB', (a.cell*a.yaws, a.cell*a.frames), (11, 8, 16))
    for fi, (T, C) in enumerate(poses):
        for yi in range(a.yaws):
            sheet.paste(render(T, C, a.cell, ctr, H, yi/a.yaws*2*math.pi),
                        (yi*a.cell, fi*a.cell))
        print('  rendered frame %d/%d' % (fi+1, a.frames))

    png, html = a.out + '.png', a.out + '.html'
    sheet.save(png)
    title = a.title or os.path.basename(a.fbx)
    open(html, 'w').write(PAGE % {
        'title': title,
        'sub': 'walk cycle sampled straight off the pack&rsquo;s own animation curves',
        'png': os.path.basename(png),
        'cell': a.cell, 'frames': a.frames, 'fmax': a.frames-1,
        'yaws': a.yaws, 'ymax': a.yaws-1,
        'period': a.period, 'start': a.start, 'stop': a.start+a.period,
        'fps': a.frames/a.period,
        'src': os.path.basename(a.fbx),
        'tris': '{:,}'.format(len(poses[0][0])),
    })
    print('wrote %s  (%dx%d)' % (png, sheet.width, sheet.height))
    print('wrote %s' % html)


if __name__ == '__main__':
    main()
