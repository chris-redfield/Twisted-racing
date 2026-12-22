#!/usr/bin/env python3
"""
tri_voxelize.py - carve a voxel figure out of several drawings of it: a front,
a back, and optionally a side.

PARKED, 2026-12-22. KEPT AS A RECORD, NOT AS A PIPELINE.
-----------------------------------------------------------------------------
This was written for a samurai drawn front/side/back, and the assets it produced
were not good enough to ship. The user's call: "this drawing is too complex to
use our methods, or we need to come up with a better solution." The samurai
assets and its entries in voxel-model-viewer.html have been removed; nothing in the
game reads this file, and nothing has since.

What is worth keeping out of it, for whoever picks this up next:

  * THE FRONT+BACK COLOUR PROJECTION IS A REAL IMPROVEMENT and is independent of
    everything that failed. sprite_voxelize smears one picture down the whole
    depth axis, so a model's back is a mirror of its front; here each voxel takes
    the colour of the surface it is nearest. That part worked.
  * THE SIDE VIEW COST MORE THAN IT PAID. A three-view hull cuts the volume to
    the profile's silhouette exactly, and that silhouette steps in and out at
    every row, so the model's FRONT surface inherits all of the stepping and the
    views you actually look at come out noisier. Measured, and the reason the
    last run was front+back only.
  * THE REAL LIMIT IS THE ART, not the carve. These drawings are ink-outlined
    cel art with fine interior detail - panel seams, trim lines, a crest, a
    scabbard - and a 48-96 voxel grid cannot hold any of it. The outline alone
    was 44% of the figure's pixels at res 96. A silhouette-based method can only
    ever return what the silhouettes agree on, and for a figure this busy that is
    a chunky blob with the detail voted away. Anything better probably needs a
    different input (a real mesh, or art drawn for the grid) rather than a
    cleverer carve.

    # what ships: front + back
    python3 tools/tri_voxelize.py \
        --front 'assets/TEST/Front-Facing Samurai Warrior.png' \
        --back  'assets/TEST/Samurai Robot Armor Back View.png' \
        --name samurai --res 64 -o assets/enemies/samurai-64.js

    # ...and add --side to measure the depth instead of guessing it
    #   --side 'assets/TEST/Armored Samurai on Magenta (1).png'

--side is OPTIONAL, and which way to go is a real trade, not an oversight. See
WHAT THE SIDE VIEW COSTS, below.

Output is byte-for-byte the same shape as tools/sprite_voxelize.py's and
tools/car_voxelize.py's, so voxMesh() in index.html / voxel-model-viewer.html reads it
with no change:
    SPRITEVOX["samurai@64"] = { res, vox, lo:[x,y,z], roles:[...], f:[role, 4 corners...] }

WHY THIS IS NOT sprite_voxelize.py
----------------------------------
sprite_voxelize has one picture, so it has to GUESS depth from width: every
horizontal run of the drawing gets a superelliptical cross-section as deep as it
is wide. That rule is right about arms and legs and wrong about everything flat.
Its own docstring says what would fix it: "give this tool a side silhouette to
intersect with, and that goes away."  This is that tool.

Two things fix that, and they are independent.

The FRONT AND BACK together are the cheap one. They are the same projection seen
from opposite ends, so for a real solid they are identical up to a mirror:
intersecting them tightens the silhouette and cancels the slop between two
hand-drawn pictures. They cannot say anything about depth - no pair of opposed
cameras can - but they do say what the model's BACK looks like, which is the
single biggest thing sprite_voxelize got wrong, because it smeared the front
picture through the volume and left the back a mirror of the front.

The SIDE is the expensive one. With it the depth is MEASURED, and the carve
becomes the soap-carving method: press the front drawing into the front face of
the block, press the profile into the side face, cut away whatever is outside
either one. Formally, a visual hull from three orthogonal cameras:

    solid(x,y,z)  =  F(y,z)  and  B(y,z)  and  S(x,z)

F and B are the same projection (down the depth axis) seen from opposite ends, so
for a real solid they are identical up to a mirror; intersecting them tightens
the silhouette and cancels drawing slop.  S is the profile and it is the new
information: it says how DEEP the figure is at every height.

THE CORNER PROBLEM, AND THE ROUNDING THAT FIXES IT
--------------------------------------------------
A three-view hull has one well-known failure. At shoulder height the front
silhouette is wide (arms out) and the side silhouette is deep (chest plus the
arm hanging beside it), and the naive intersection is their OUTER PRODUCT - a
rectangle - so the four corners fill in and the arms fuse into one slab. Exactly
the artefact sprite_voxelize warned about, arrived at from the other direction.

So the hull is intersected with a third, synthetic constraint: per height, per
horizontal run of the front silhouette, a superellipse in the (depth, lateral)
cross-section, centred on the profile and with

    half-depth = min( profile half-depth at this height,  run half-width * aspect )

A wide run (the torso) is limited by the measured profile and comes out as the
rounded slab a chest is. A narrow run (an arm, a leg) is limited by its own
width and comes out ROUND, because that is what a limb is - and crucially it is
no longer allowed to inherit the torso's depth. The hull supplies the truth, the
superellipse supplies the roundness the silhouettes cannot know about.

--keep-profiles (on) then re-stamps both source silhouettes as a one-voxel sheet,
so that looked at dead ahead or dead sideways the model is EXACTLY the drawing,
however thin the feature (the crest blade, the sword).

WHAT THE SIDE VIEW COSTS
------------------------
Measured depth is not free, and on this samurai it lost more than it won, which
is why the shipped models are front+back. Two reasons, both visible in
.shots/samurai-bench.png:

  * The profile's silhouette steps in and out at EVERY row - a pauldron here, a
    belt knot there, the scabbard, the crest. The hull is cut to it exactly, so
    the model's front surface inherits all of that stepping, every step turns
    into a lit facet, and the front and three-quarter views - the ones the game
    actually shows - come out visibly noisier than the smooth superellipse the
    guess produces. The profile is only ever seen edge-on, so the detail it buys
    is detail nobody looks at, paid for in the views everybody looks at.
  * The three drawings do not quite agree. This samurai's profile is 2% shorter
    than his front (1374 px against 1403) and his aspect ratio differs more than
    that, so normalising all three to the same height slides his landmarks a
    voxel or two apart, and the hull cuts at the disagreement.

Without --side, the depth falls back to the sprite_voxelize rule - a run is as
deep as it is wide, capped at --cap of the figure's width - and the front and
back do the rest. --cap defaults to 0.45 rather than sprite_voxelize's 0.34,
which was tuned for the sentry and leaves an armoured figure looking pressed.

COLOUR: TWO PROJECTIONS, OR THREE
---------------------------------
sprite_voxelize smears the front picture straight through the volume, so the back
of the model is a mirror of its front. Here every voxel asks which surface it is
nearest - front, back, or (with --side) either flank - and takes that drawing's
colour. The back of the model is the back drawing. This half of what the extra
images buy costs nothing and is kept whether or not --side is given; with only
two drawings the flanks simply fall to whichever of front and back is nearer.

Colours become ROLES, not RGB, because that is what rasterCar understands: three
of them (body/accent/shadowed) are tints of the one colour the caller picks, the
rest are fixed. See role_of() for the mapping of this palette.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image

# every role rasterCar knows (index.html ~L3224). body/accent/shadowed are tinted
# from the caller's colour; dark/glass/tyre/metal/lamp/tail are fixed.
ROLES = ['dark', 'shadowed', 'body', 'accent', 'metal', 'lamp', 'tail', 'glass', 'tyre']

ap = argparse.ArgumentParser()
ap.add_argument('--front', required=True)
ap.add_argument('--side',  default=None,
                help='the profile. WITHOUT it depth is guessed from width (see --cap)')
ap.add_argument('--back',  default=None, help='optional; without it the back is the front mirrored')
ap.add_argument('-o', '--out', required=True)
ap.add_argument('--name', default=None, help='key in SPRITEVOX (default: the --front file stem)')
ap.add_argument('--res', type=int, default=64, help='voxels tall (default 64)')
ap.add_argument('--height', type=float, default=22.0, help='world units tall (FOE.H)')
ap.add_argument('--key', default='magenta', choices=['magenta', 'green'],
                help='the background colour to drop (default magenta)')
ap.add_argument('--side-faces', default='left', choices=['left', 'right'],
                help='which way the figure looks in the side drawing (default left)')
ap.add_argument('--round', type=float, default=3.0,
                help='superellipse exponent: 2 = elliptical, higher = boxier (default 3)')
ap.add_argument('--aspect', type=float, default=1.0,
                help="a run may not be deeper than its width times this (default 1)")
ap.add_argument('--silhouette', default='and', choices=['and', 'or', 'front'],
                help='how front and back silhouettes combine (default and)')
ap.add_argument('--tol', type=int, default=1,
                help='voxels of slack when intersecting front with back (default 1)')
ap.add_argument('--keep-profiles', dest='keep', action='store_true', default=True)
ap.add_argument('--no-keep-profiles', dest='keep', action='store_false')
ap.add_argument('--erode', type=int, default=-1,
                help="voxels of the drawing's ink outline to pull off the skin "
                     "(default: scale with --res, 1 voxel per 56)")
ap.add_argument('--smooth', type=int, default=2,
                help='majority-filter passes over the roles, to kill speckle (default 2)')
ap.add_argument('--cap', type=float, default=0.45,
                help='NO --side only: max depth as a fraction of the figure width. '
                     'sprite_voxelize.py used 0.34, tuned for the sentry; 0.45 suits '
                     'an armoured figure (default 0.45)')
ap.add_argument('--cover', type=float, default=0.42,
                help='fraction of a voxel cell the drawing must fill to count as solid (default 0.42)')
ap.add_argument('--quiet', action='store_true')
a = ap.parse_args()
name = a.name or os.path.splitext(os.path.basename(a.front))[0]
say = (lambda *x: None) if a.quiet else (lambda *x: print(*x))
if a.erode < 0: a.erode = max(1, round(a.res / 56.0))

NZ = a.res

# ---------------------------------------------------------------- the key
def keyed(rgb):
    """True where the pixel is BACKGROUND."""
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    if a.key == 'green':                           # fpsgun.js's chroma key
        return (g >= 150) & (r <= 120) & (b <= 120)
    # the magenta these three were drawn on: ~(243,9,96). Red armour is ~(235,45,45)
    # and never gets this blue, so the b window is what separates them.
    return (r > 170) & (g < 90) & (b > 50) & (b < 160) & ((r - g) > 110) & ((r - b) > 60)

def load(path, flip=False):
    """-> (mask[NZ,W] bool, rgb[NZ,W] float), cropped to the figure and scaled so
    the figure is exactly NZ voxels tall.

    The downsample is MASKED, and that matters more than it sounds. An ordinary
    resize averages the magenta background into every edge pixel, and a blend of
    magenta and black outline lands at something like (120,20,50) - which no
    longer keys out, and which role_of() quite reasonably calls RED. At res 48
    the figure is 27 voxels wide, so that fringe is most of its surface and the
    whole model bakes crimson. So: average the colour over the figure's pixels
    ALONE (a BOX resize is an area mean, so dividing the masked sum by the
    coverage gives exactly that), and let coverage decide the silhouette."""
    src = Image.open(path).convert('RGB')
    if flip: src = src.transpose(Image.FLIP_LEFT_RIGHT)
    full = np.asarray(src).astype(np.float32)
    solid = (~keyed(full.astype(np.int16))).astype(np.float32)
    ys, xs = np.nonzero(solid)
    if not len(ys): sys.exit('%s keyed out entirely' % path)
    y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
    full, solid = full[y0:y1, x0:x1], solid[y0:y1, x0:x1]
    H0, W0 = y1 - y0, x1 - x0
    W = max(1, round(NZ * W0 / H0))
    box = lambda m: np.asarray(Image.fromarray(np.ascontiguousarray(m), 'F')
                               .resize((W, NZ), Image.BOX), np.float32)
    cov = box(solid)
    rgb = np.stack([box(full[:, :, c] * solid) for c in range(3)], -1) / np.maximum(cov, 1e-6)[..., None]
    mask = cov >= a.cover
    say('  %-34s %dx%d px -> %d wide x %d tall' % (os.path.basename(path), W0, H0, W, NZ))
    return mask, rgb

say('[%s @ %d]' % (name, NZ))
mF, cF = load(a.front)
# the figure turns around, so its left and right swap: the back drawing is
# mirrored before it is compared with the front.
mB, cB = load(a.back, flip=True) if a.back else (mF.copy(), cF.copy())
mS, cS = load(a.side) if a.side else (None, None)

# ---------------------------------------------------------------- line the views up
def pad_to(mask, rgb, W, dx):
    """mask/rgb moved dx columns right inside a W-wide field."""
    m = np.zeros((NZ, W), bool); c = np.zeros((NZ, W, 3), np.float32)
    w = mask.shape[1]
    s0, s1 = max(0, -dx), min(w, W - dx)
    if s1 > s0:
        m[:, s0 + dx:s1 + dx] = mask[:, s0:s1]
        c[:, s0 + dx:s1 + dx] = rgb[:, s0:s1]
    return m, c

# front and back share the lateral axis, so the back slides until it agrees with
# the front. Brute force over +-12% of the width: a 1-D search, and the XOR it
# minimises is exactly the disagreement the hull would otherwise have to cut.
NY = max(mF.shape[1], mB.shape[1]) + 2 * a.tol + 2
offF = (NY - mF.shape[1]) // 2
mF, cF = pad_to(mF, cF, NY, offF)
best, bdx = None, 0
span = max(2, int(0.12 * mB.shape[1]))
for dx in range((NY - mB.shape[1]) // 2 - span, (NY - mB.shape[1]) // 2 + span + 1):
    m, _ = pad_to(mB, cB, NY, dx)
    bad = int((m ^ mF).sum())
    if best is None or bad < best: best, bdx = bad, dx
mB, cB = pad_to(mB, cB, NY, bdx)
if a.back:
    say('  back aligned %+d voxels against the front  (%.1f%% of the silhouette still disagrees)'
        % (bdx - offF, 100.0 * best / max(1, int((mF | mB).sum()))))

if a.side:
    NX = mS.shape[1]                        # the profile MEASURES the depth
else:
    # No profile, so depth has to be GUESSED from width again, the way
    # sprite_voxelize.py does it: a run is as deep as it is wide, capped. See the
    # note at the top of this file for what that costs and what it does not.
    # against the FIGURE's width, not NY - NY carries the alignment padding, and
    # measuring the cap against that would quietly make him deeper than asked
    fig_w = int((mF | mB).any(axis=0).sum())
    NX = max(3, int(round(a.cap * fig_w)) | 1)   # odd, so it has a centre

# ---------------------------------------------------------------- the carve
# model axes, matching the cars and sprite_voxelize: +x forward (the way it
# faces), +y lateral, +z up. Image row 0 is the TOP, so z = NZ-1-row.
def rows_up(m):   return m[::-1]                    # [z][u]
def rgb_up(c):    return c[::-1]
MF, MB = rows_up(mF), rows_up(mB)
CF, CB = rgb_up(cF), rgb_up(cB)
# Without a profile the "side mask" is just the open box: it constrains nothing,
# and the per-run superellipse below is left to do all the work alone.
MS = rows_up(mS) if a.side else np.ones((NZ, NX), bool)
CS = rgb_up(cS) if a.side else None
# the side drawing looks left by default: its leftmost column is the FRONT of the
# figure, which is +x, so the columns run backwards.
if a.side and a.side_faces == 'left':
    MS, CS = MS[:, ::-1], CS[:, ::-1]

def dilate1d(row, t):
    if t <= 0: return row
    out = row.copy()
    for s in range(1, t + 1):
        out[:-s] |= row[s:]; out[s:] |= row[:-s]
    return out

if   a.silhouette == 'front': MY = MF
elif a.silhouette == 'or':    MY = MF | MB
else:                         MY = np.array([dilate1d(MF[k], a.tol) & dilate1d(MB[k], a.tol)
                                             for k in range(NZ)])

def runs(row):
    """the maximal spans of True in a 1-D mask, as (lo, hi) inclusive."""
    out, j, W = [], 0, len(row)
    while j < W:
        if not row[j]: j += 1; continue
        k = j
        while k + 1 < W and row[k + 1]: k += 1
        out.append((j, k)); j = k + 1
    return out

vol = np.zeros((NX, NY, NZ), dtype=bool)
n = a.round
for k in range(NZ):
    ry_row, sx_row = MY[k], MS[k]
    franns, sruns = runs(ry_row), runs(sx_row)
    if not franns or not sruns: continue
    # The profile is NOT one blob per height. At knee height this samurai's
    # scabbard crosses down in FRONT of his legs with clear background between,
    # and the crest horn does the same above his helmet. Taking the whole
    # first-to-last span would centre the legs on that gap and make them twice as
    # deep as they are. So the runs are kept apart: the LONGEST one is the body,
    # and the rest are protrusions hanging off it.
    core = max(sruns, key=lambda r: r[1] - r[0])
    for (j, j2) in franns:
        cy, ry = (j + j2) / 2.0, (j2 - j + 1) / 2.0
        for (i0, i1) in sruns:
            cx, rx = (i0 + i1) / 2.0, (i1 - i0 + 1) / 2.0
            # depth: the profile says how deep, the run's own width says how deep
            # it is ALLOWED to be. The smaller wins, which is what stops an arm
            # from inheriting the chest's depth.
            hx0 = max(0.5, min(rx, ry * a.aspect))
            # width: the body run spans the full front silhouette, but a
            # protrusion must not. A sword tip six voxels deep that crossed a
            # twenty-voxel-wide pair of legs would otherwise be extruded into a
            # plate right across them; capped by its own depth it stays a sword.
            # Neither silhouette can say where along y it sits, so it goes on the
            # centreline of the run it belongs to - which is exactly right for
            # the crest, and the best guess available for the scabbard.
            hy0 = ry if (i0, i1) == core else max(0.5, min(ry, rx * a.aspect))
            jlo = max(j,  int(np.ceil(cy - hy0 - 0.5)))
            jhi = min(j2, int(np.floor(cy + hy0 + 0.5)))
            for jj in range(jlo, jhi + 1):
                ty = abs(jj - cy) / max(hy0, 1e-6)
                if ty > 1: continue
                hx = hx0 * (1 - ty ** n) ** (1 / n)      # superellipse, solved for x
                lo_i = max(0, int(np.ceil(cx - hx - 0.5)))
                hi_i = min(NX - 1, int(np.floor(cx + hx + 0.5)))
                if hi_i < lo_i: continue
                seg = np.zeros(NX, bool); seg[lo_i:hi_i + 1] = True
                vol[:, jj, k] |= seg & sx_row            # ...and the profile cuts it


say('  grid %d(depth) x %d(lateral) x %d(tall),  solid %d voxels (%.1f%% of the box)'
    % (NX, NY, NZ, vol.sum(), 100.0 * vol.sum() / vol.size))

# Does the carve actually agree with the drawings it was carved from? Project the
# volume back down each axis and score it against the silhouette that made it.
# This is the one claim the method has to earn, so it is measured every run, not
# eyeballed. Short of 1.00 is the hull being generous, never mean: a visual hull
# can only ever contain the true shape.
def iou(got, want): return (got & want).sum() / max(1, (got | want).sum())
hull_f, hull_s = iou(vol.any(axis=0), MY.T), iou(vol.any(axis=1), MS.T)

if a.keep:
    # A one-voxel sheet of each source silhouette, so that seen head-on or
    # side-on the model is EXACTLY the drawing however thin the feature - the
    # crest blade, the scabbard. The rounding above is a guess about the inside
    # and it is allowed to be; the outline is not a guess, and this pins it.
    for k in range(NZ):
        ry_row, sx_row = MY[k], MS[k]
        franns, sruns = runs(ry_row), runs(sx_row)
        if not franns or not sruns: continue
        core = max(sruns, key=lambda r: r[1] - r[0])
        vol[int(round((core[0] + core[1]) / 2.0)), ry_row, k] = True
        if a.side:          # with no profile the side "mask" is the open box, and
                            # stamping it would run a full-depth fin down his spine
            body = max(franns, key=lambda r: r[1] - r[0])
            vol[sx_row, int(round((body[0] + body[1]) / 2.0)), k] = True

say('  silhouette agreement: front %.3f -> %.3f' % (hull_f, iou(vol.any(axis=0), MY.T))
    + ('   side %.3f -> %.3f' % (hull_s, iou(vol.any(axis=1), MS.T)) if a.side
       else '   (no side drawing: depth is a guess, nothing to score it against)'))
say('    (rounded hull alone -> after the exactness sheet; 1.000 = the drawing exactly.')
say('     A hull can only ever be generous, never mean, so short of 1.000 is the')
say('     superellipse having trimmed a corner the drawing had.)')
if min(hull_f, hull_s if a.side else 1.0) < 0.80:
    say('  ** the carve is losing the drawings - check --cover and --round **')

# ---------------------------------------------------------------- the colours
def role_of(r, g, b):
    mx, mn = max(r, g, b), min(r, g, b)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = (mx - mn) / mx if mx else 0.0
    if lum < 42:      return 'dark'                        # the ink outline, deep joints
    if sat < 0.22:    return 'accent' if lum > 170 else 'metal'
    if r >= g and r >= b:                                  # the warm half of the wheel
        if g > 0.55 * r and b < 0.60 * r: return 'lamp'    # yellow: crest, belt, sandals, sword
        return 'tail'                                      # red: shoulders, cords
    if lum >= 120:    return 'accent'                      # bright blue
    if lum >= 72:     return 'body'                        # blue limbs
    return 'shadowed'                                      # the slate armour plate

def shift(arr, dy, dx, fill=0):
    out = np.full_like(arr, fill)
    y0, y1 = max(0, dy), min(arr.shape[0], arr.shape[0] + dy)
    x0, x1 = max(0, dx), min(arr.shape[1], arr.shape[1] + dx)
    out[y0:y1, x0:x1] = arr[y0 - dy:y1 - dy, x0 - dx:x1 - dx]
    return out

N4 = ((1, 0), (-1, 0), (0, 1), (0, -1))
DARK, LAMP = ROLES.index('dark'), ROLES.index('lamp')

def roleize(mask, rgb, tag):
    """one drawing -> a grid of role indices, outline eroded and speckle voted out."""
    ri = np.zeros(mask.shape, np.int8)
    ys, xs = np.nonzero(mask)
    for y, x in zip(ys, xs):
        r, g, b = rgb[y, x]
        ri[y, x] = ROLES.index(role_of(int(r), int(g), int(b)))
    # The drawing's bold ink outline is a 2D convention: a line AROUND the
    # figure, not a black stripe on the model. So any `dark` voxel within --erode
    # of the background takes the nearest painted colour instead; dark pixels
    # deeper in (the panel seams, the joints) are real shading and are left alone.
    #
    # This needs far LESS erosion than sprite_voxelize's 3, and the reason is the
    # three views. There, one picture was smeared down the whole depth axis, so
    # the outline column painted the model's entire left and right flank black
    # and only a deep peel could save it. Here the flanks take their colour from
    # the SIDE drawing, so the front outline only ever touches front-facing
    # voxels - it is a line again, which is what it was drawn as. Eroding harder
    # than that actively hurts: the ink is bounded by the red trim lines, so a
    # deep peel floods red out over the slate chest.
    if a.erode > 0:
        inner = mask.copy()
        for _ in range(a.erode):
            keep = inner.copy()
            for dy, dx in N4: keep &= shift(inner, dy, dx, False)
            inner = keep
        todo = (mask & ~inner) & (ri == DARK)
        n0 = int(todo.sum())
        known = mask & (ri != DARK)
        for _ in range(a.erode + 2):
            if not todo.any(): break
            for dy, dx in N4:
                take = todo & shift(known, dy, dx, False)
                if not take.any(): continue
                ri[take] = shift(ri, dy, dx)[take]
                known |= take; todo &= ~take
        say('    %-5s outline: %d skin pixels repainted, %d left dark' % (tag, n0 - int(todo.sum()), int(todo.sum())))
    # the drawing holds more detail than the grid does: seams and shading steps
    # land on single voxels and read as salt and pepper. A majority vote turns
    # them back into the flat plates armour actually is.
    for _ in range(max(0, a.smooth)):
        counts = np.zeros((len(ROLES),) + mask.shape, np.int16)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                m, r = shift(mask, dy, dx, False), shift(ri, dy, dx)
                w = 2 if (dy == 0 and dx == 0) else 1
                for q in range(len(ROLES)): counts[q] += ((r == q) & m) * w
        keep_lamp = mask & (ri == LAMP)          # the crest is thin and must not be voted away
        ri = np.where(mask, counts.argmax(axis=0), 0).astype(np.int8)
        ri[keep_lamp] = LAMP
    return ri

RF, RB = roleize(MF, CF, 'front'), roleize(MB, CB, 'back')
RS = roleize(MS, CS, 'side') if a.side else None

# Every voxel asks which SURFACE it is nearest - front, back, or the closer of the
# two sides - and takes that drawing's colour. This is what the three views buy:
# the model's back is the back drawing, not a mirror of its front.
xi = np.arange(NX)[:, None, None]
yj = np.arange(NY)[None, :, None]
BIG = NX + NY
xmax = np.where(vol.any(axis=0), np.argmax(vol[::-1], axis=0), 0)       # per (y,z)
xmax = (NX - 1) - xmax
xmin = np.argmax(vol, axis=0)
ymax = (NY - 1) - np.argmax(vol[:, ::-1, :], axis=1)                    # per (x,z)
ymin = np.argmax(vol, axis=1)
dF = np.where(vol, xmax[None, :, :] - xi, BIG)
dB = np.where(vol, xi - xmin[None, :, :], BIG)
# ...and with no profile there is no third drawing to ask, so the flanks fall to
# whichever of front and back they are nearer. They are a seam either way.
dS = (np.where(vol, np.minimum(yj - ymin[:, None, :], ymax[:, None, :] - yj), BIG)
      if a.side else np.full(vol.shape, BIG))
pick = np.argmin(np.stack([dF, dB, dS]), axis=0)                        # 0 front, 1 back, 2 side
rf3 = np.broadcast_to(RF.T[None, :, :], vol.shape)                      # RF is [z][y] -> [x][y][z]
rb3 = np.broadcast_to(RB.T[None, :, :], vol.shape)
rs3 = np.broadcast_to(RS.T[:, None, :], vol.shape) if a.side else rf3   # RS is [z][x] -> [x][y][z]
ROLE_AT = np.where(vol, np.choose(pick, [rf3, rb3, rs3]), -1).astype(np.int8)
if not a.quiet:
    tot = max(1, int(vol.sum()))
    src = tuple(100.0 * ((pick == q) & vol).sum() / tot for q in (0, 1, 2))
    say('  colour from: front %.0f%%  back %.0f%%' % src[:2]
        + ('  side %.0f%%' % src[2] if a.side else '  (no side drawing)'))

# ---------------------------------------------------------------- the surface
# one quad per exposed voxel face, greedy-merged into big rectangles per role
# (rasterCar culls by winding, so each is wound CCW seen from outside)
faces = []
def emit(axis, pos, u0, v0, u1, v1, role, positive):
    if axis == 0:                                   # +-x : u = y, v = z
        c = [(pos, u0, v0), (pos, u1, v0), (pos, u1, v1), (pos, u0, v1)]
    elif axis == 1:                                 # +-y : u = x, v = z
        c = [(u0, pos, v0), (u0, pos, v1), (u1, pos, v1), (u1, pos, v0)]
    else:                                           # +-z : u = x, v = y
        c = [(u0, v0, pos), (u1, v0, pos), (u1, v1, pos), (u0, v1, pos)]
    if not positive: c = [c[0], c[3], c[2], c[1]]
    faces.append([role] + [q for p in c for q in p])

def greedy(plane, axis, pos, positive):
    P = plane.copy(); U, V = P.shape
    for u in range(U):
        for v in range(V):
            r = P[u, v]
            if r < 0: continue
            w = 1
            while u + w < U and P[u + w, v] == r: w += 1
            h = 1
            while v + h < V and (P[u:u + w, v + h] == r).all(): h += 1
            P[u:u + w, v:v + h] = -1
            emit(axis, pos, u, v, u + w, v + h, int(r), positive)

for axis in (0, 1, 2):
    size = vol.shape[axis]
    for pos in range(size + 1):
        below = np.take(vol, pos - 1, axis=axis) if pos > 0 else None
        above = np.take(vol, pos, axis=axis) if pos < size else None
        rb_ = np.take(ROLE_AT, pos - 1, axis=axis) if pos > 0 else None
        ra_ = np.take(ROLE_AT, pos, axis=axis) if pos < size else None
        if below is not None:
            greedy(np.where(below & (~above if above is not None else True), rb_, -1), axis, pos, True)
        if above is not None:
            greedy(np.where(above & (~below if below is not None else True), ra_, -1), axis, pos, False)
say('  faces: %d' % len(faces))

# ---------------------------------------------------------------- emit
vox = a.height / NZ
# Feet on z=0, and spinning about the LEGS rather than about the middle of the
# box: the crest juts forward and the sword juts back, so a bbox centre would put
# the axis of rotation somewhere behind the figure and make it wobble.
foot = vol[:, :, :max(2, NZ // 4)]
occ_y = foot.any(axis=(0, 2)); occ_x = foot.any(axis=(1, 2))
jmid = (np.nonzero(occ_y)[0].mean() + 0.5) if occ_y.any() else NY / 2
imid = (np.nonzero(occ_x)[0].mean() + 0.5) if occ_x.any() else NX / 2
lo = [-imid * vox, -jmid * vox, 0.0]
data = {'res': NZ, 'vox': round(vox, 6), 'lo': [round(v, 5) for v in lo],
        'roles': ROLES, 'f': [int(v) for row in faces for v in row]}
key = '%s@%d' % (name, NZ)
js = ('// made by tools/tri_voxelize.py from %s%s%s - do not edit\n'
      '(window.SPRITEVOX = window.SPRITEVOX || {})[%s] = %s;\n'
      % (os.path.basename(a.front),
         ' + ' + os.path.basename(a.back) if a.back else '',
         ' + ' + os.path.basename(a.side) if a.side else ' (no side view)',
         json.dumps(key), json.dumps(data, separators=(',', ':'))))
os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
open(a.out, 'w').write(js)
say('  wrote %s  (%.1f KB)' % (a.out, os.path.getsize(a.out) / 1024))
