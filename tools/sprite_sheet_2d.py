#!/usr/bin/env python3
"""
sprite_sheet_2d.py - pack a HAND-DRAWN TURNAROUND sheet into a foe sprite sheet
the game can draw, without voxelizing it.

    python3 tools/sprite_sheet_2d.py assets/pink-bear-sprite-sheet.png \
            --name bear --cells 16 --vsc 4 -o assets/enemies/bear-2d.js

    -> window.FOE_SPRITES.bear = { src:'data:image/png;base64,...',
                                   n, fw, fh, vsc, ax, ay }

WHY A .js OF BASE64 AND NOT THE .png
------------------------------------
The same reason tools/enemy_images.py does it, and it is not cosmetic: a page
opened from file:// may DRAW a plain image file but not read its pixels back,
and index.html's ASCII pass does rcCtx.getImageData() over the whole raycaster
pane every frame. Point the sprite at a .png on disk and the canvas is tainted
the first time a bear is on screen, getImageData throws a SecurityError, and the
ASCII view dies - with nothing to suggest the sprite was the cause. A data URL
is same-origin and keeps the canvas clean.

KEY FIRST, SHRINK AFTER
-----------------------
Also from enemy_images.py, and the reason is worth repeating here because this
sheet is keyed on WHITE. Downscale first and the figure's black outline blends
into the white background on the way down; the blend is then neither white
enough to key nor dark enough to be the outline, and the sprite gets a pale
halo that reads as a glow. So the key happens at full resolution and the
downscale carries the alpha with it.

FLOOD FILL, NOT A COLOUR KEY
----------------------------
"Every white pixel is background" is wrong here: measured on the pink bear,
3,872 pixels of white live INSIDE the silhouette - teeth, eye glints, the white
of the mechanical plating. Keying by colour punches holes through him. The
background is instead found by filling inwards from each cell's border, so only
white that is CONNECTED TO THE OUTSIDE is removed.

REGISTRATION
------------
A turnaround has to be anchored or the figure swims as it turns. Every cell is
cropped at ONE bounding box - the union over all of them - rather than trimmed
to its own content, so a frame that happens to be narrow keeps its position
instead of being stretched to fill the cell.
"""

import argparse
import base64
import io
import json
import os
import sys

import numpy as np

try:
    from PIL import Image
except ImportError:
    sys.exit('needs Pillow:  pip install Pillow')


def flood_bg(mask):
    """Scanline flood fill inwards from the border of a boolean `mask`.

    `mask` is True where a pixel COULD be background (near the key colour).
    Returns the subset reachable from the border - PIL's ImageDraw.floodfill is
    pure Python and far too slow over 16 cells of 700x900, and scipy.ndimage is
    not importable in this environment (NumPy ABI mismatch), so this is a plain
    scanline fill: push a seed, run it left and right to the span's ends, then
    seed the rows above and below along that span.
    """
    h, w = mask.shape
    out = np.zeros_like(mask)
    stack = []
    for x in range(w):
        if mask[0, x]:     stack.append((0, x))
        if mask[h-1, x]:   stack.append((h-1, x))
    for y in range(h):
        if mask[y, 0]:     stack.append((y, 0))
        if mask[y, w-1]:   stack.append((y, w-1))

    while stack:
        y, x = stack.pop()
        if out[y, x] or not mask[y, x]:
            continue
        xl = x
        while xl > 0 and mask[y, xl-1] and not out[y, xl-1]:
            xl -= 1
        xr = x
        while xr < w-1 and mask[y, xr+1] and not out[y, xr+1]:
            xr += 1
        out[y, xl:xr+1] = True
        for ny in (y-1, y+1):
            if 0 <= ny < h:
                row_m, row_o = mask[ny], out[ny]
                nx = xl
                while nx <= xr:
                    if row_m[nx] and not row_o[nx]:
                        stack.append((ny, nx))
                        while nx <= xr and row_m[nx]:
                            nx += 1
                    nx += 1
    return out


def dilate(m, r):
    """r steps of 4-connected growth, by array shifts."""
    out = m.copy()
    for _ in range(r):
        g = out.copy()
        g[1:, :] |= out[:-1, :]
        g[:-1, :] |= out[1:, :]
        g[:, 1:] |= out[:, :-1]
        g[:, :-1] |= out[:, 1:]
        out = g
    return out


def cut_alpha(cell, key, tol, soft):
    """One cell, RGB uint8 -> RGBA with the outside keyed out.

    Hard inside the flood-filled region; a SOFT ramp in the two-pixel collar
    around it, so the antialiased outline keeps its gradient instead of ending
    in a ring of nearly-white opaque pixels."""
    d = np.abs(cell.astype(np.int16) - np.asarray(key, np.int16)).sum(2)
    bg = flood_bg(d < tol)
    a = np.full(cell.shape[:2], 255, np.uint8)
    a[bg] = 0
    collar = dilate(bg, 2) & ~bg
    ramp = np.clip(d / float(soft), 0.0, 1.0)
    a[collar] = (ramp[collar]*255).astype(np.uint8)
    return np.dstack([cell, a])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('-o', '--out', required=True, help='the .js to write')
    ap.add_argument('--name', required=True, help='key in FOE_SPRITES')
    ap.add_argument('--cells', type=int, required=True, help='frames across the sheet')
    ap.add_argument('--height', type=float, default=22.0,
                    help='how tall the figure stands, in WORLD units (FOE.H is 22)')
    ap.add_argument('--vsc', type=float, default=4.0,
                    help='sheet pixels per world unit (FOE_VSC is 4; match it so '
                         'the sprite has the same pixel density as the voxel foes)')
    ap.add_argument('--pad', type=int, default=2, help='transparent margin, in sheet px')
    ap.add_argument('--key', default='255,255,255', help='background colour (default white)')
    ap.add_argument('--tol', type=int, default=30, help='sum-of-channels distance that counts as background')
    ap.add_argument('--soft', type=int, default=150, help='distance over which the collar ramps to opaque')
    ap.add_argument('--front', type=int, default=0,
                    help='which SOURCE cell is the front view, facing the viewer (default 0)')
    ap.add_argument('--spin', default='ccw', choices=['ccw', 'cw'],
                    help="which way the turnaround rotates as the cell index rises. "
                         "ccw: the figure's nose swings towards screen-LEFT, which is "
                         "what the voxel sheets do and what the pink bear does.")
    a = ap.parse_args()

    key = tuple(int(x) for x in a.key.split(','))
    im = Image.open(a.src).convert('RGB')
    A = np.asarray(im)
    H, W, _ = A.shape
    if W % a.cells:
        sys.exit('sheet width %d is not divisible by %d cells' % (W, a.cells))
    CW = W // a.cells
    print('%s  %dx%d  ->  %d cells of %dx%d' % (os.path.basename(a.src), W, H, a.cells, CW, H))

    # 1. key every cell at FULL resolution
    cells, boxes = [], []
    for c in range(a.cells):
        rgba = cut_alpha(A[:, c*CW:(c+1)*CW], key, a.tol, a.soft)
        cells.append(rgba)
        ys, xs = np.where(rgba[:, :, 3] > 0)
        boxes.append((xs.min(), xs.max(), ys.min(), ys.max()))
        print('   cell %2d  content x %4d..%4d  y %4d..%4d' % (c, *boxes[-1]))

    # 2. ONE box for all of them - see REGISTRATION
    x0 = min(b[0] for b in boxes); x1 = max(b[1] for b in boxes)
    y0 = min(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    cw, ch = x1-x0+1, y1-y0+1
    print('union crop: x %d..%d  y %d..%d  (%dx%d)' % (x0, x1, y0, y1, cw, ch))

    # 3. downscale so the figure is `height` world units at `vsc` px per unit
    th = int(round(a.height*a.vsc))
    tw = max(1, int(round(cw*th/ch)))
    fw, fh = tw + 2*a.pad, th + 2*a.pad
    print('frame %dx%d (figure %dx%d + %d pad)  sheet %dx%d'
          % (fw, fh, tw, th, a.pad, fw*a.cells, fh))

    sheet = Image.new('RGBA', (fw*a.cells, fh), (0, 0, 0, 0))
    for c, rgba in enumerate(cells):
        sub = Image.fromarray(rgba[y0:y1+1, x0:x1+1], 'RGBA').resize((tw, th), Image.LANCZOS)
        sheet.paste(sub, (c*fw + a.pad, a.pad), sub)

    buf = io.BytesIO()
    sheet.save(buf, 'PNG', optimize=True)
    png = buf.getvalue()
    b64 = base64.b64encode(png).decode('ascii')

    # WHICH COLUMN THE GAME'S FRAME NUMBER MEANS.
    #
    # foe.js picks a frame with   yaw = f.a - look - PI/2;  fr = round(yaw/TAU*n)
    # and a baked voxel sheet renders its column `fr` at   yaw = fr/n*TAU,  with
    # rasterCar keeping faces whose normal has +y (ny*kz + nz*ky > 0) - so the
    # camera sits on +y, a model's +x nose points at it when sin(yaw) = +1, and
    #
    #     COLUMN 4 OF 16 IS THE ONE FACING THE CAMERA.
    #
    # Verified on the droid rather than assumed: in car space its `lamp` face
    # lens sits at x +2.3..+2.6 and its `tail` vent at x -2.0..-2.4, and the
    # vent is what shows in columns 10..13 - so those are its back and 4 is its
    # front. A hand-drawn sheet starts its turnaround wherever the artist began,
    # so `off`/`dir` rotate it onto that convention:
    #
    #     column = (off + dir*fr) mod n
    #
    # dir -1 is for a sheet that turns the other way; drawn the wrong way round
    # a foe spins backwards as you circle it, which reads as the sprite sliding
    # rather than as an error.
    quarter = a.cells//4
    dirn = 1 if a.spin == 'ccw' else -1
    off = (a.front - dirn*quarter) % a.cells
    print('front cell %d, %s -> off %d, dir %+d  (game frame %d picks cell %d)'
          % (a.front, a.spin, off, dirn, quarter, (off + dirn*quarter) % a.cells))

    entry = {
        'src': 'data:image/png;base64,' + b64,
        'n':   a.cells,
        'fw':  fw,
        'fh':  fh,
        'vsc': a.vsc,
        'ax':  fw/2.0,             # his centreline
        'ay':  fh - a.pad,         # his feet: where the ground goes
        'off': off,
        'dir': dirn,
    }
    body = json.dumps(entry)
    with open(a.out, 'w') as fh_:
        fh_.write('// made by tools/sprite_sheet_2d.py from %s - do not edit\n'
                  '// A 2D foe: %d yaws of hand-drawn art, NOT voxelized. foe.js reads\n'
                  '// FOE_SPRITES through foeSpriteSheet(), which hands the draw path the\n'
                  '// same {cv, n, fw, fh, vsc, ax, ay} a baked voxel sheet has.\n'
                  % (os.path.basename(a.src), a.cells))
        fh_.write('(window.FOE_SPRITES = window.FOE_SPRITES || {})[%s] = %s;\n'
                  % (json.dumps(a.name), body))
    print('wrote %s  (png %.0f KB, base64 %.0f KB)'
          % (a.out, len(png)/1024, len(b64)/1024))


if __name__ == '__main__':
    main()
