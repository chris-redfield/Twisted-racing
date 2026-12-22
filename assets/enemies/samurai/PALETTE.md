# Samurai — source asset notes

Downloaded from **Sketchfab**. `source/Samurai(sketchfab_test).fbx`, 74,032 tris
across two objects (`Samurai` 72,759 + `katana` 1,273), six materials, Y-up,
193 units tall, authored in an A-pose with the arms out.

> **TODO before shipping: record the author and licence.** HANDOFF.md already
> carries the same open question for both turrets ("author not recorded in the
> download"). Do not let this one become the third.

## Why this file exists

The pack shipped 82 MB of 4K PBR maps (BaseColor / Normal / Metallic /
Roughness / Emissive / Alpha). **The pipeline uses none of them**:
car_voxelize.py maps `"materials": {name: role}` straight to a colour role and
the game's own palette does the colouring, exactly as tools/turrets/turret1.json
does. So the textures were mined for what they could tell us and then deleted.
This is that information, kept so nobody has to download 82 MB again to answer
"what colour was it?".

Dominant colours by coverage (12-colour adaptive quantise of each map, UV-gutter
black dropped first — a flat average of these maps is mud, every material
averaging to roughly #3a2318).

## What each material is, and its real colours

| material | tris | height band (0 feet, 1 head) | reach \|x\| | what it is |
|---|---|---|---|---|
| `top_mat`     | 17887 (24.6%) | 0.57 .. 1.00 | 77 | helmet **and the arms** |
| `details_mat` | 24038 (33.0%) | 0.34 .. 0.66 | 29 | skirt / kusazuri / belt |
| `armor_mat`   | 13082 (18.0%) | 0.60 .. 0.84 | 21 | torso cuirass (do) |
| `legs_mat`    |  7044 ( 9.7%) | 0.00 .. 0.57 | 31 | legs and feet |
| `weapon_mat`  |  6454 ( 8.9%) | 0.29 .. 0.74 | 46 | scabbard and sword rig |
| `body_mat`    |  4254 ( 5.8%) | 0.54 .. 0.83 | 42 | shoulders / upper arms |
| `katana` (its own object) | 1273 | 0.38 .. 0.54 | 85 | the held blade |

```
armor_mat    base   #1e0f0c 11.3%  #ae723f 10.0%  #5f2916 9.8%  #8f5e36 9.4%  #815430 9.3%  #784720 9.0%
body_mat     base   #351515 12.1%  #2b1110 10.7%  #311313 9.9%  #694630 9.0%  #501d13 9.0%  #996237 8.9%
details_mat  base   #39150f 15.7%  #4c1911 13.0%  #693517 10.5%  #281512 9.7%  #381e1a 9.4%  #c7844a 8.1%
legs_mat     base   #5d5c5a 14.4%  #120d0b 12.7%  #381818 12.6%  #321414 12.4%  #361515 9.8%  #271c17 8.5%
top_mat      base   #3e3f2e 11.6%  #af7c42 10.5%  #582f23 10.4%  #724829 10.3%  #221c19 9.9%  #17110f 9.0%
top_mat      EMISS  #4b7514  9.7%  #385a0e  8.5%  #253e08 9.2%   (the green glow on the forearms)
weapon_mat   base   #332e23 12.1%  #434342 12.0%  #595651 11.7%  #4c4744 8.7%  #3a1a18 9.6%  #23231a 8.3%
weapon_mat   EMISS  #659e1a  9.7%  #61971a  8.3%  #121e05 14.5%  (the green glow on the blade)
```

Read as: dark red-brown lacquer with **gold/bronze trim** (`#ae723f`, `#af7c42`,
`#c7844a`), **steel** on the weapon (`#434342`, `#595651`), **grey cloth** on the
legs (`#5d5c5a`), and an **acid-green emissive** on the forearms and the blade
edge — which is the model's one striking feature and the thing worth keeping.

## The emissive is the awkward one

The glow lives on `top_mat` and `weapon_mat`, but only on PART of each: `top_mat`
is the helmet AND the arms, and only the forearms glow. A role is per material,
so there is no way to light just the forearms without splitting the mesh by UV
region. Either the whole of `top_mat` glows or none of it does.

## Provenance

Downloaded by the user from **Sketchfab** as `shadowflame-samurai.zip` (164 MB,
29 files; kept in this folder and ignored by `assets/**/*.zip`). Only the FBX and
8 of the 29 maps are used - the 6 `*_BaseColor` and 2 `*_Emissive` - and the
Normal / Metallic / Roughness / Alpha maps were never extracted, because nothing
downstream has a lighting model that would read them.

For the record, since it came up repeatedly: **the two TURRETS are public
domain**, confirmed by the user. `tools/turrets/*.json` used to say the author
was "not recorded ... see HANDOFF before shipping", which was stale and kept
being re-raised; both recipes now say so plainly. Nothing is outstanding there.
