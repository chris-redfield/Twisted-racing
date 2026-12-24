#!/usr/bin/env python3
"""Render an .obj (with its .mtl colours) from several yaws into one PNG sheet.
A desk check for tools/samurai_mesh.py - NOT part of the game."""
import sys, os, math
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
yaws = int(sys.argv[3]) if len(sys.argv) > 3 else 6
CELL = int(sys.argv[4]) if len(sys.argv) > 4 else 300
UP = (sys.argv[5] if len(sys.argv) > 5 else 'z').lower()   # 'z' or 'y' (FBX packs are Y-up)
# 6th arg 'bymat': ignore the .mtl and give every MATERIAL its own colour. A
# Sketchfab OBJ pack often declares `mtllib x.mtl` and then does not ship the
# file - the notfreedom download is 73 textures and no .mtl - so the whole
# model renders one flat grey and you cannot see which part is which. The carve
# recipes key off material names anyway, so this is the view that matters when
# deciding what each one should become.
BYMAT = len(sys.argv) > 6 and sys.argv[6].lower() == 'bymat'

mats, cur = {}, None
mtl = os.path.splitext(src)[0] + '.mtl'
if os.path.exists(mtl):
    for ln in open(mtl):
        w = ln.split()
        if not w: continue
        if w[0] == 'newmtl': cur = w[1]; mats[cur] = (170, 170, 170)
        elif w[0] == 'Kd' and cur: mats[cur] = tuple(int(float(x)*255) for x in w[1:4])

def _hue(i, n):
    """evenly spaced, mid-value so the shading still reads on top of it"""
    h = (i/max(1, n))*6.0; c = 200; x = int(c*(1 - abs(h % 2 - 1))); k = int(h) % 6
    r, g, b = [(c,x,0),(x,c,0),(0,c,x),(0,x,c),(x,0,c),(c,0,x)][k]
    return (r+45, g+45, b+45)

V, VC, tris, cols, names = [], [], [], [], []
seen = {}                     # material -> first-seen index, for BYMAT colours
matof = []                    # the material of each triangle
mat = 'default'
for ln in open(src):
    w = ln.split()
    if not w: continue
    if w[0] == 'v':
        V.append([float(x) for x in w[1:4]])
        # `v x y z r g b` - the extended form, written when colours are baked
        VC.append([float(x) for x in w[4:7]] if len(w) >= 7 else None)
    elif w[0] == 'usemtl':
        mat = w[1]
        if mat not in seen: seen[mat] = len(seen)
    elif w[0] == 'o': names.append(w[1])
    elif w[0] == 'f':
        idx = [int(t.split('/')[0]) - 1 for t in w[1:]]
        for i in range(1, len(idx) - 1):
            tris.append([idx[0], idx[i], idx[i+1]]); cols.append(mats.get(mat, (170,170,170)))
            matof.append(mat)
if BYMAT:
    cols = [_hue(seen.get(m, 0), len(seen)) for m in matof]
    print('by material: ' + ', '.join('%s=#%02x%02x%02x' % (m, *_hue(i, len(seen)))
                                      for m, i in sorted(seen.items(), key=lambda kv: kv[1])))
V = np.array(V)
if UP == 'y':                      # swap into Z-up so the rest of this reads straight
    V = V[:, [0, 2, 1]]; V[:, 1] *= -1
T = V[np.array(tris)]
if VC and all(c is not None for c in VC):      # baked per-vertex colour wins
    VCa = np.array(VC, float)*255.0
    C = VCa[np.array(tris)].mean(axis=1)
    print('using baked vertex colours')
else:
    C = np.array(cols, float)
print('objects %d  tris %d' % (len(names), len(T)))
lo, hi = V.min(0), V.max(0)
print('bbox: w=%.3f d=%.3f h=%.3f   (w/h %.3f, d/w %.3f)'
      % (hi[1]-lo[1], hi[0]-lo[0], hi[2]-lo[2],
         (hi[1]-lo[1])/(hi[2]-lo[2]), (hi[0]-lo[0])/(hi[1]-lo[1])))
ctr = np.array([(lo[0]+hi[0])/2, (lo[1]+hi[1])/2, 0.0]); H = hi[2]-lo[2]
L = np.array([-0.42,-0.58,0.70]); L /= np.linalg.norm(L)
sheet = Image.new('RGB', (CELL*yaws, CELL), (11,8,16))
for yi in range(yaws):
    a = yi/yaws*2*math.pi; c, s = math.cos(a), math.sin(a)
    P = T - ctr
    X = P[:,:,0]*c - P[:,:,1]*s; D = P[:,:,0]*s + P[:,:,1]*c; Z = P[:,:,2]
    n = np.cross(np.stack([X[:,1]-X[:,0], D[:,1]-D[:,0], Z[:,1]-Z[:,0]],1),
                 np.stack([X[:,2]-X[:,0], D[:,2]-D[:,0], Z[:,2]-Z[:,0]],1))
    nl = np.linalg.norm(n,axis=1); nl[nl==0]=1; n /= nl[:,None]
    sh = (0.50 + 0.50*np.clip(n@L,0,1))[:,None]
    sc = CELL*0.90/H
    sx = CELL/2 + X*sc; sy = CELL*0.96 - Z*sc
    px = np.zeros((CELL,CELL,3), np.float32); zb = np.full((CELL,CELL), -1e9, np.float32)
    for t in np.argsort(D.mean(axis=1)):
        ax,ay,bx,by,cx,cy = sx[t,0],sy[t,0],sx[t,1],sy[t,1],sx[t,2],sy[t,2]
        x0,x1 = int(max(0,min(ax,bx,cx))), int(min(CELL-1,max(ax,bx,cx)+1))
        y0,y1 = int(max(0,min(ay,by,cy))), int(min(CELL-1,max(ay,by,cy)+1))
        if x1<x0 or y1<y0: continue
        den = (by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
        if abs(den) < 1e-9: continue
        XX,YY = np.meshgrid(np.arange(x0,x1+1)+0.5, np.arange(y0,y1+1)+0.5)
        w0 = ((by-cy)*(XX-cx)+(cx-bx)*(YY-cy))/den
        w1 = ((cy-ay)*(XX-cx)+(ax-cx)*(YY-cy))/den
        w2 = 1-w0-w1
        m = (w0>=-1e-6)&(w1>=-1e-6)&(w2>=-1e-6)
        if not m.any(): continue
        z = w0*D[t,0]+w1*D[t,1]+w2*D[t,2]
        sub = zb[y0:y1+1, x0:x1+1]; hit = m & (z>sub)
        sub[hit] = z[hit]
        px[y0:y1+1, x0:x1+1][hit] = np.clip(C[t]*sh[t],0,255)
    sheet.paste(Image.fromarray(px.astype(np.uint8)), (yi*CELL, 0))
sheet.save(out); print('wrote', out)
