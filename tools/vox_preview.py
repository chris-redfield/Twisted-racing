#!/usr/bin/env python3
"""Render a SPRITEVOX/VOXCARS .js through the game's own shading, as a PNG
contact sheet of yaws. A desk check for the voxelizers - NOT part of the game."""
import json, re, math, argparse
import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('js'); ap.add_argument('-o','--out', required=True)
ap.add_argument('--yaws', type=int, default=8)
ap.add_argument('--col', default='#a8b6d4')      # FOE_COL
ap.add_argument('--cell', type=int, default=200)
ap.add_argument('--ky', type=float, default=0.16)  # 0.16 first-person, 0.62 top-down
ap.add_argument('--lift', type=float, default=1.9)
a = ap.parse_args()

d = json.loads(re.search(r'=\s*(\{.*\});?\s*$', open(a.js).read().strip(), re.S).group(1))
def hx(h,f):
    n=int(h[1:],16); return [min(255,max(0,int(((n>>16)&255)*f))), min(255,max(0,int(((n>>8)&255)*f))), min(255,max(0,int((n&255)*f)))]
P = {'body':hx(a.col,1), 'accent':hx(a.col,1.32), 'shadowed':hx(a.col,.62), 'dark':hx('#241d2c',1),
     'glass':hx('#241d38',1), 'tyre':hx('#14111a',1), 'metal':hx('#585265',1), 'lamp':hx('#ffe7a0',1), 'tail':hx('#d8343c',1)}
vox, lo, roles, f = d['vox'], d['lo'], d['roles'], d['f']
faces=[]
for i in range(0, len(f), 13):
    r = roles[f[i]]
    v = [[lo[0]+f[i+1+3*q]*vox, lo[1]+f[i+2+3*q]*vox, lo[2]+f[i+3+3*q]*vox] for q in range(4)]
    faces.append((r, np.array(v)))
L = np.array([-0.42,-0.58,0.70]); L/=np.linalg.norm(L)
KY=a.ky; KZ=math.sqrt(1-KY*KY)
H = max(p[2] for _,v in faces for p in v)
cell=a.cell; sheet=Image.new('RGB',(cell*a.yaws, cell),(11,8,16))
for yi in range(a.yaws):
    yaw = yi/a.yaws*2*math.pi
    c,s = math.cos(yaw), math.sin(yaw)
    px = np.zeros((cell,cell,3), np.float32); zb = np.full((cell,cell), -1e9, np.float32)
    scale = cell*0.80/H
    ox, oy = cell/2, cell*0.92
    for r,v in faces:
        w = np.stack([v[:,0]*c - v[:,1]*s, v[:,0]*s + v[:,1]*c, v[:,2]], 1)
        a1,b1 = w[1]-w[0], w[2]-w[0]
        nrm = np.cross(a1,b1); nl=np.linalg.norm(nrm) or 1; nrm=nrm/nl
        if nrm[1]*KZ + nrm[2]*KY <= 0.001: continue
        lam = max(0.0, float(nrm@L)); col = np.array(P[r], np.float32)*(0.44+0.72*lam)
        sx = ox + w[:,0]*scale
        sy = oy - (w[:,2]*KZ - w[:,1]*KY)*scale
        dep = w[:,1]*KZ + w[:,2]*KY
        for tri in ((0,1,2),(0,2,3)):
            A,B,C = [np.array([sx[t],sy[t],dep[t]]) for t in tri]
            den = (B[1]-C[1])*(A[0]-C[0]) + (C[0]-B[0])*(A[1]-C[1])
            if abs(den) < 1e-9: continue
            x0,x1 = int(max(0,math.floor(min(A[0],B[0],C[0])))), int(min(cell-1,math.ceil(max(A[0],B[0],C[0]))))
            y0,y1 = int(max(0,math.floor(min(A[1],B[1],C[1])))), int(min(cell-1,math.ceil(max(A[1],B[1],C[1]))))
            if x1<x0 or y1<y0: continue
            X,Y = np.meshgrid(np.arange(x0,x1+1)+0.5, np.arange(y0,y1+1)+0.5)
            w0 = ((B[1]-C[1])*(X-C[0]) + (C[0]-B[0])*(Y-C[1]))/den
            w1 = ((C[1]-A[1])*(X-C[0]) + (A[0]-C[0])*(Y-C[1]))/den
            w2 = 1-w0-w1
            m = (w0>=0)&(w1>=0)&(w2>=0)
            if not m.any(): continue
            z = w0*A[2]+w1*B[2]+w2*C[2]
            sub = zb[y0:y1+1, x0:x1+1]
            hit = m & (z > sub)
            sub[hit] = z[hit]
            px[y0:y1+1, x0:x1+1][hit] = col
    img = Image.fromarray(np.clip(px*a.lift,0,255).astype(np.uint8))
    sheet.paste(img, (yi*cell, 0))
sheet.save(a.out); print('wrote', a.out, sheet.size)
