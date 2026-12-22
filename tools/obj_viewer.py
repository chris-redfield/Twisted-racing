#!/usr/bin/env python3
"""
obj_viewer.py - wrap an .obj (+ .mtl) into ONE self-contained .html you can
orbit in a browser. No server, no CDN, no network: the geometry is embedded as
base64 typed arrays and drawn with plain WebGL.

    python3 tools/obj_viewer.py model.obj out.html [--up y]

A desk check for the carve's inputs, so a mesh can be LOOKED AT before anything
is voxelized. A PNG contact sheet cannot answer "is that arm inside the sleeve?"
and this can. Not part of the game.
"""
import sys, os, base64, json, argparse
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('obj'); ap.add_argument('out')
ap.add_argument('--up', default='z', choices=['y', 'z'])
ap.add_argument('--title', default=None)
a = ap.parse_args()

mats, cur = {}, None
mtl = os.path.splitext(a.obj)[0] + '.mtl'
if os.path.exists(mtl):
    for ln in open(mtl):
        w = ln.split()
        if not w: continue
        if w[0] == 'newmtl': cur = w[1]; mats[cur] = (0.66, 0.66, 0.66)
        elif w[0] == 'Kd' and cur: mats[cur] = tuple(float(x) for x in w[1:4])

V, VC, tris, tcol, tobj = [], [], [], [], []
cm, co = 'default', 'default'
names = []
for ln in open(a.obj):
    w = ln.split()
    if not w: continue
    if w[0] == 'v':
        V.append([float(x) for x in w[1:4]])
        # `v x y z r g b` - the extended form, written when colours are baked
        VC.append([float(x) for x in w[4:7]] if len(w) >= 7 else None)
    elif w[0] == 'usemtl': cm = w[1]
    elif w[0] == 'o':
        co = w[1]
        if co not in names: names.append(co)
    elif w[0] == 'f':
        idx = [int(t.split('/')[0]) - 1 for t in w[1:]]
        for i in range(1, len(idx) - 1):
            tris.append([idx[0], idx[i], idx[i+1]])
            tcol.append(mats.get(cm, (0.66, 0.66, 0.66)))
            tobj.append(names.index(co) if co in names else 0)
V = np.array(V, np.float32); F = np.array(tris, np.int32)
if a.up == 'y':
    V = V[:, [0, 2, 1]].copy(); V[:, 1] *= -1
# flatten: one vertex per corner, so each face keeps a flat colour and normal
P = V[F].reshape(-1, 3).astype(np.float32)
if VC and all(c is not None for c in VC):      # baked per-vertex colour wins
    C = np.array(VC, np.float32)[F].reshape(-1, 3)
    print('using baked vertex colours')
else:
    C = np.repeat(np.array(tcol, np.float32), 3, axis=0)
O = np.repeat(np.array(tobj, np.float32), 3)
e = P.reshape(-1, 3, 3)
n = np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0])
n /= (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
N = np.repeat(n.astype(np.float32), 3, axis=0)
lo, hi = P.min(0), P.max(0); ctr = (lo + hi) / 2; rad = float(np.linalg.norm(hi - lo)) / 2
b64 = lambda x: base64.b64encode(np.ascontiguousarray(x, np.float32).tobytes()).decode()

html = """<!doctype html><html><head><meta charset=utf-8><title>%(title)s</title>
<style>html,body{margin:0;height:100%%;background:#0b0810;color:#e8e0f0;
font:13px/1.5 ui-monospace,monospace;overflow:hidden}
canvas{display:block}#hud{position:fixed;left:12px;top:10px;pointer-events:none;text-shadow:0 1px 3px #000}
#hud b{color:#ff7a3c}#legend{position:fixed;right:12px;top:10px;text-align:right;text-shadow:0 1px 3px #000}
#legend div{cursor:pointer;pointer-events:auto;opacity:.95}#legend s{opacity:.35}
i{color:#8a7f9c;font-style:normal}</style></head><body>
<canvas id=c></canvas>
<div id=hud><b>%(title)s</b><br><i>drag orbit &middot; wheel zoom &middot; shift-drag pan<br>%(tris)s triangles &middot; click a name to hide</i></div>
<div id=legend></div>
<script>
const NAMES=%(names)s, COLS=%(legcols)s;
const dec=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new Float32Array(u.buffer)};
const P=dec("%(P)s"),N=dec("%(N)s"),C=dec("%(C)s"),O=dec("%(O)s");
const CTR=%(ctr)s, RAD=%(rad)f;
const cv=document.getElementById('c'),gl=cv.getContext('webgl',{antialias:true});
function rs(){cv.width=innerWidth*devicePixelRatio;cv.height=innerHeight*devicePixelRatio;gl.viewport(0,0,cv.width,cv.height)}
addEventListener('resize',rs);rs();
const vs=`attribute vec3 p,n,c;attribute float o;uniform mat4 M;uniform vec3 HID;varying vec3 vc,vn;varying float vo;
void main(){vc=c;vn=n;vo=o;gl_Position=M*vec4(p,1.0);}`;
const fs=`precision mediump float;varying vec3 vc,vn;varying float vo;uniform sampler2D HT;
void main(){ if(texture2D(HT,vec2((vo+0.5)/64.0,0.5)).r<0.5) discard;
 vec3 L=normalize(vec3(-0.42,-0.58,0.70));float d=max(dot(normalize(vn),L),0.0);
 gl_FragColor=vec4(vc*(0.42+0.68*d),1.0);}`;
function sh(t,s){const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);
 if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(x));return x}
const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,vs));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs));
gl.linkProgram(pr);gl.useProgram(pr);
function buf(d,nm,sz){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,gl.STATIC_DRAW);
 const l=gl.getAttribLocation(pr,nm);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,sz,gl.FLOAT,false,0,0)}
buf(P,'p',3);buf(N,'n',3);buf(C,'c',3);buf(O,'o',1);
const hid=new Uint8Array(64*4).fill(255);
const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
function upt(){gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,64,1,0,gl.RGBA,gl.UNSIGNED_BYTE,hid)}
upt();gl.enable(gl.DEPTH_TEST);
let yaw=0.6,pit=0.12,dist=RAD*2.6,px=0,py=0,drag=null;
cv.onmousedown=e=>drag={x:e.clientX,y:e.clientY,s:e.shiftKey};
onmouseup=()=>drag=null;
onmousemove=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
 if(drag.s){px-=dx*RAD/400;py+=dy*RAD/400}else{yaw+=dx*0.01;pit=Math.max(-1.5,Math.min(1.5,pit+dy*0.01))}};
cv.onwheel=e=>{e.preventDefault();dist*=Math.exp(e.deltaY*0.001)};
function mul(a,b){const o=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;
 for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s}return o}
function draw(){
 const asp=cv.width/cv.height,f=1/Math.tan(0.5),near=RAD*0.02,far=RAD*20;
 const Pm=new Float32Array([f/asp,0,0,0, 0,f,0,0, 0,0,(far+near)/(near-far),-1, 0,0,2*far*near/(near-far),0]);
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pit),sp=Math.sin(pit);
 const ex=CTR[0]+px+dist*cp*sy, ey=CTR[1]+dist*cp*cy*-1, ez=CTR[2]+py+dist*sp;
 const zx=ex-CTR[0]-px,zy=ey-CTR[1],zz=ez-CTR[2]-py;const zl=Math.hypot(zx,zy,zz);
 const z=[zx/zl,zy/zl,zz/zl];const up=[0,0,1];
 let x=[up[1]*z[2]-up[2]*z[1],up[2]*z[0]-up[0]*z[2],up[0]*z[1]-up[1]*z[0]];
 const xl=Math.hypot(...x);x=x.map(v=>v/xl);
 const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
 const t=[CTR[0]+px,CTR[1],CTR[2]+py];
 const Vm=new Float32Array([x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
  -(x[0]*ex+x[1]*ey+x[2]*ez),-(y[0]*ex+y[1]*ey+y[2]*ez),-(z[0]*ex+z[1]*ey+z[2]*ez),1]);
 gl.uniformMatrix4fv(gl.getUniformLocation(pr,'M'),false,mul(Pm,Vm));
 gl.clearColor(0.043,0.031,0.063,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.drawArrays(gl.TRIANGLES,0,P.length/3);requestAnimationFrame(draw)}
draw();
const lg=document.getElementById('legend');
NAMES.forEach((nm,i)=>{const d=document.createElement('div');
 d.innerHTML='<span style="color:'+COLS[i]+'">&#9632;</span> '+nm;
 d.onclick=()=>{const on=hid[i*4]>127;hid[i*4]=on?0:255;upt();
  d.innerHTML=(on?'<s>':'')+'<span style="color:'+COLS[i]+'">&#9632;</span> '+nm+(on?'</s>':'')};
 lg.appendChild(d)});
</script></body></html>"""

legcols = ['#%02x%02x%02x' % tuple(int(255*v) for v in mats.get(n, (.66,.66,.66))) for n in names]
open(a.out, 'w').write(html % dict(
    title=a.title or os.path.basename(a.obj), tris='{:,}'.format(len(F)),
    names=json.dumps(names), legcols=json.dumps(legcols),
    P=b64(P), N=b64(N), C=b64(C), O=b64(O),
    ctr=json.dumps([round(float(v), 4) for v in ctr]), rad=rad))
print('wrote %s  (%.1f MB, %d tris, %d groups)' % (a.out, os.path.getsize(a.out)/1e6, len(F), len(names)))
