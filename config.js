// =============================================================================
//  SCRAPHEAP - config.js : every knob worth turning, in one place
// =============================================================================
// index.html loads this file first, so every name below is visible to the game
// exactly as written here. Change a number, reload the page - that's all.
//
// Units: distances are WORLD UNITS (the car is ~38 long, the road 360 wide),
// speeds are units per second, times are seconds, angles are radians unless the
// name says DEG. The HUD shows metres: see RUN.UNITS_PER_M.
//
// `const` = read once at load. `let` = a starting value the game can also change
// while you play (the key that changes it is in the comment).
//
// Don't rename anything here: the game looks these up by name. Adding a new
// name does nothing until the game reads it.
"use strict";

// -----------------------------------------------------------------------------
// 1. THE RUN - menu -> horizontal leg -> the corner -> vertical leg -> the city
// -----------------------------------------------------------------------------
// The road is one path: leg 1 runs left to right (+x), a quarter circle turns it
// to run up the screen (-y), and leg 2 carries straight on into the city.
// Lengths are measured along the middle of the road. The scroll starts at CAM_V0
// and creeps up to CAM_VMAX. Measured in game (2026-11-07): LEG1 11725 = 70.0 s,
// the bend 3.7 s, LEG2 13580 = 66.9 s. Leg 2's end is rounded on to the next city
// chunk (CITY_CH, ~6.5 s of road), so it moves in steps: 13580 -> 66.9 s, anything
// up to 14980 -> 73.4 s. (Before: 15500 / 18800 = 89.9 s / 91.1 s.)
const RUN = {
  LEG1:          11725,  // horizontal survival, start -> corner (70 s)
  CORNER_R:        420,  // radius of the 90-degree bend (middle of the road); the
                         // inside edge is CORNER_R - ROAD_HW, so keep it > ROAD_HW
  LEG2:          13580,  // vertical survival, corner -> city gate (66.9 s, see above)
  QUIET:           650,  // no enemies spawn this close (before/after) to the corner
  UNITS_PER_M:      10,  // HUD distance: world units per metre shown
  // the framing of each leg. Leg 1 is CONVOY's, leg 2 ASCENT's; through the bend
  // the game eases from one to the other.
  ZOOM_H:         0.80,  // world scale on the horizontal leg
  ZOOM_V:         0.72,  // ...and the vertical leg (smaller = see more road)
  VIEW_BIAS_V:    0.66,  // vertical leg: where your car's spot sits down the screen
                         // (0.5 = centre; higher = see further up the road)
  CRUISE_BAND_H:    74,  // W/S trims your speed +/- this around the scroll pace
  CRUISE_BAND_V:   100,
};

// -----------------------------------------------------------------------------
// 2. THE ROAD, THE SCROLL AND THE FRAME
// -----------------------------------------------------------------------------
const ROAD_HW   = 180;           // half-width of the drivable road (barriers at +/- this)
const CAM_V0    = 150;           // starting forced scroll speed (world units/s)
const CAM_VMAX  = 214;           // top forced scroll speed
const CAM_RAMP  = 0.5;           // how fast the scroll speeds up (units/s per s)

// The ends of the frame push back rather than blocking: carry a little way past
// the line and get eased home. K is how hard it pulls, C takes the bounce out of
// the return, MAX is a hard backstop so nothing can throw the car out of frame.
const WALL_K = 4, WALL_C = 3, WALL_MAX = 80;
// The most the FRONT line may put you below the scroll pace while it reels you in.
// Without it the spring pays for the ground a boost gained by taking the speed back
// out of the car - measured at 233 -> 31 against a 153 scroll, which handed you
// straight back to the pack and made using the boost a mistake. The frame is
// allowed to stop the gap OPENING as hard as it likes (that part is unchanged, and
// is what holds you at the line when you simply hold W); it is not allowed to drive
// the car slower than the road. The backstop below still makes leaving impossible.
const WALL_REEL = 30;
// how much of the visible road, front and back, stays out of bounds for the car
const FRAME_FRONT_PAD = 60, FRAME_BACK_PAD_H = 60, FRAME_BACK_PAD_V = 40;

// BOOST - one charge, spend it, wait for it. SPACE, the player's car only.
//
// In the survival stages the player's speed is a REGULATOR (see updateCar): W/S
// pick a target inside CRUISE_BAND around the scroll pace and the throttle serves
// it. So a boost is not a force added to the car - it is a higher target, plus the
// ceiling and the acceleration to reach it. Shoving velocity in directly is the
// thing the stuck-car notes say never to do.
//
// It also needs somewhere to GO. Holding W already parks you near FRONT_MAX, so a
// boost that only raises the target would spend itself against the frame's front
// spring and gain no ground. BOOST_ROOM lends the frame extra room while it burns,
// eased in and out through c.boostEase - a step back to FRONT_MAX at the end would
// leave you 90 units "over" and get slapped, which is the hard wall all over again.
const BOOST_ADD   = 95;          // forward target/ceiling on top of the cruise band
const BOOST_ACC   = 700;         // acceleration while it burns (CAR_ACC is 330)
const BOOST_TIME  = 1.0;         // seconds one charge burns for (was 0.9 - too short to feel)
const BOOST_COOL  = 10;          // seconds to recharge from the end of the burn, at BOOST level 0
                                 // (the BOOST upgrade cuts it: see BOOST_COOL_PER_LEVEL in 3b)
const BOOST_ROOM  = 130;         // extra front-of-frame room while it burns
// how fast boostEase moves, as a multiplier per second. In hard, so the room is
// there before the car is; out slow (~3s), so the front line never retreats out
// from under a car that is still ahead of where it used to be.
const BOOST_EASE_IN = 0.001, BOOST_EASE_OUT = 0.37;

// -----------------------------------------------------------------------------
// 3. THE PLAYER'S CAR
// -----------------------------------------------------------------------------
const CAR_HP  = 200;             // the player's hull points, before HEALTH upgrades (was 130)
const ENEMY_HP_BASE = 130;       // enemies' hull: ENEMY_TYPE.hp multiplies this (kept apart from CAR_HP,
                                 // so the player can get tougher without the enemies following)
const CAR_TOP = 232;             // top speed off the scroll (city, and enemies x pace)
const CAR_ACC = 330;             // acceleration
// base weapon damage, the same for everyone (enemies never get upgrades)
const GUN_DMG     = 7;           // machine gun, per bullet (one every 0.14 s)
const MISSILE_DMG = 34;          // missile, at the centre of its blast (radius 62, falls off to the edge)

// -----------------------------------------------------------------------------
// 3b. PLAYER UPGRADES - the effects. HOW they are earned isn't decided yet.
// -----------------------------------------------------------------------------
// Four tracks, each with levels 0..UPGRADE_MAX. Level 0 = no upgrade. Only the
// player's car uses them. UPGRADES below holds the current levels; set a number
// there to try a level out (it is read when a run starts).
//
//   armor    cuts every hit the car takes by a percentage. Level 1 = ARMOR_MIN,
//            level UPGRADE_MAX = ARMOR_MAX, evenly spaced between
//            (6/12/18/24/30/36 % as set). Change the range here, nothing else.
//   health   + HEALTH_PER_LEVEL hull points each (6 x 40 = 240 more, so 440 max)
//   gun      + GUN_DMG_PER_LEVEL machine-gun damage per bullet each
//            (6 x 1.5 = +9, so 7 -> 16 per bullet)
//   missile  + MISSILE_DMG_PER_LEVEL of the BASE missile damage each, added, not
//            compounded (6 x 20% = +120%, so 34 -> 74.8)
//   boost    - BOOST_COOL_PER_LEVEL seconds off the boost recharge each
//            (6 x 1s = 10s -> 4s). The recharge is what limits the boost, not its
//            strength: the burn is 1s, so at level 0 you hold a charge 9% of the
//            time. Raising BOOST_ADD instead would spend itself against the
//            frame's front spring and gain no ground - see section 2.
//
// Armor and health stack: what it takes to wreck the car is HP / (1 - armor).
// Base 200; all 6 health + all 6 armor = 440 / 0.64 = 687, 3.4x the base car
// (with the old 10..60 % armor it was 1100, 5.5x - which is why it came down).
const UPGRADE_MAX = 6;
const ARMOR_MIN = 0.06, ARMOR_MAX = 0.36;   // +6 % a level (was 10..60 %)
const HEALTH_PER_LEVEL      = 40;
const HEAL_PICKUP = 0.175;          // green square heals this share of max hull: 35 at 200, 56 at 320, 77 at 440
                                    // (was a flat 35). Idea for later: heal power as its own upgrade.
const GUN_DMG_PER_LEVEL     = 1.5;
const MISSILE_DMG_PER_LEVEL = 0.20;
const BOOST_COOL_PER_LEVEL  = 1.0;  // seconds off BOOST_COOL a level (10 -> 4 at level 6)
let   UPGRADES = { armor:0, health:0, gun:0, missile:0, boost:0 };   // levels every run STARTS with (testing)

// -----------------------------------------------------------------------------
// 3b-bis. ON-FOOT UPGRADES - the HERO himself, never the car
// -----------------------------------------------------------------------------
// The Scrap Saints fit these at their city garage, for the same cash as the car's.
// Everything here is the WALKER: section 3b is the car and the two never mix.
// Levels 0..WALK_UP_MAX.
//
//   hull    + WALK_HP_PER_LEVEL on WALK_HP (50 -> 100 at level 5, his call). A
//           guard's blow is QUEST.GUARD_DMG_WALK 5 and a bolt is FOE_GUN.DMG_WALK
//           3, so a level is two more blows. For scale: measured at the bunker, 14
//           guards put 59 damage into a player standing still for 10 s - fatal at
//           level 0, and survivable from level 1.
//   sprint  + WALK_STAM_PER_LEVEL seconds of running. NOTE this track ships a
//           RESTRICTION: running used to be free and now comes out of a tank.
//           WALK_STAM is deliberately short (3 s at RUN_SPD 92 is only 276
//           units, so it will NOT carry him across town at level 0): a sprint
//           is a burst you spend on one chase, and the track is what buys the
//           range back (13 s at level 5 is ~1200 units).
//   pdmg    + PISTOL_DMG_PER_LEVEL a pistol hit (18 -> 27 at level 5, his call:
//           33 was too much next to the car's gun)
//   prate   - PISTOL_RATE_PER_LEVEL off the gap between shots (0.30 -> 0.20,
//           so 60 -> 90 damage a second before the pdmg track is counted)
//   repair  held, standing still, and he patches himself. Level 0 CANNOT: the rig
//           is a thing he buys (his call), so until he does, NOTHING heals him on
//           foot - the green squares are the car's. Level 1 is WALK_REPAIR_RATE a
//           second and it caps at 10 by level 5. It breaks the moment anything
//           hits him, so it is never a mid-fight heal. No parts or kit on
//           purpose: an inventory for one item is more bookkeeping than the
//           mechanic is worth.
//
// Car speed is NOT on this list and should not be. On the legs the throttle is a
// regulator inside RUN.CRUISE_BAND around the scroll pace, so a faster car gains
// nothing there (section 2 learned this with BOOST_ADD); CAR_TOP only changes the
// city. An on-foot speed upgrade has no such regulator behind it, which is why
// the sprint TANK is the speed track here.
const WALK_UP_MAX = 5;
const WALK_HP_PER_LEVEL = 10;        // 50 -> 100
const WALK_STAM = 3.0;               // seconds of sprint at level 0
const WALK_STAM_PER_LEVEL = 2.0;     // ...and per level (3 -> 13 at 5)
const WALK_STAM_REFILL = 0.8;        // tank-seconds refilled per second while walking
const WALK_STAM_STILL = 2.0;         // x that while standing still: stopping is the way to recover
const WALK_STAM_MIN = 0.8;           // a sprint cannot START below this, so an empty tank
                                     // cannot be stutter-tapped for free bursts
const PISTOL_DMG_PER_LEVEL = 1.8;    // 18 -> 27 (pistolDmgAt rounds: 18 20 22 23 25 27)
const PISTOL_RATE_PER_LEVEL = 0.02;  // 0.30 -> 0.20 s between shots
const WALK_REPAIR_RATE = 4;          // hull a second at level 1 (level 0 CANNOT repair)...
const WALK_REPAIR_PER_LEVEL = 1.5;   // ...plus this a level after the first (4 -> 10 at level 5)
const WALK_REPAIR_MOVE = 8;          // units/s: move faster than this and the repair breaks
const WALK_REPAIR_KEY = 'KeyV';      // held. R is the resolution toggle, so V it is
let   WALK_UPGRADES = { hull:0, sprint:0, pdmg:0, prate:0, repair:0 };   // levels a run STARTS with (testing)

// -----------------------------------------------------------------------------
// 3c. THE SCRAP SAINTS - cash per kill, and their garage at the checkpoint
// -----------------------------------------------------------------------------
// A rogue robot outfit that pays you for destroying state robot property. Every
// enemy YOU wreck (gun, missile, ram) pays its BOUNTY. At the checkpoint (the
// start of the bend) the game stops at their garage: spend it on upgrades
// (section 3b) or a repair, then carry on into leg 2. Wreck on leg 2 and you
// restart at the checkpoint with what you left the garage with.
//
// Leg 1 shows ~6-13 enemies (10 on average, measured), ~$25 a kill, so ~4 kills
// buy one upgrade, ~8 buy two, ~12 three.
const SAINTS = {
  BOUNTY: { batedor:20, soldado:25, tanque:35, sentry:10 },   // cash per kill, by enemy type
  // A sentry pays LESS than any car on purpose: it is on foot, it has 40 hull
  // against your pistol's 18 a hit, and it does not chase you at speed. State
  // property is state property, so it pays - just not like wrecking a Collector.
  PRICE0:        100,  // an upgrade's first level...
  PRICE_STEP:     50,  // ...and every next level of the same track costs this much more (100, 150, 200...)
  REPAIR0:        40,  // a full repair...
  REPAIR_PER_LV:   5,  // ...plus this for every upgrade level you own, all tracks (light on purpose)
  DEV_CASH:      500,  // dev mode (I): K adds this much; J opens the garage anywhere on the run
};

// -----------------------------------------------------------------------------
// 3c-bis. HOW SHARP THE SENTRY'S FIRST-PERSON SPRITE IS
// -----------------------------------------------------------------------------
// rasterCar's `vsc` is pixels per world unit. bakeFoeSheet used to pass 1, so the
// 22-unit sentry baked into a 26-pixel sprite and was then MAGNIFIED by distance:
//
//     distance   drawn    magnification of a 26 px sheet
//       200 u     16 px   none (the sheet was bigger than needed)
//       120 u     27 px   x1.0
//        60 u     54 px   x2.1
//        25 u    129 px   x5.0
//        18 u    179 px   x6.9   <- FOE_AI.STOP: where a provoked sentry stops
//
// So the closer one got, the worse it looked, and at arm's length it was an
// unreadable smear. Nothing was wrong with the ART: sentry@96 is voxelised at
// res 96 and the bake was throwing three quarters of it away.
//
// 4 is the CEILING, not a taste: it makes a 103 px frame, which is the model's own
// 96-voxel resolution. Past that there is nothing left to extract and you would
// have to re-voxelise. 3 (74 px) already looks close; 1 does not.
//
// What it costs, all of it ONE-OFF and shared by every sentry alive (the sheet is
// keyed by model name, so 220 of them cost what one does):
//        vsc | frame  | sheet    | memory
//          1 | 15x26  | 240x156  | 0.14 MB   <- what this used to be
//          2 | 30x52  | 480x312  | 0.57 MB
//          3 | 44x78  | 704x468  | 1.26 MB
//          4 | 59x103 | 944x618  | 2.23 MB   <- here
// (measured off sentry@96: R 6.31, zmax 22.0, through foeSheetNew's own formula)
// Per FRAME it costs nothing extra: the blit runs with imageSmoothingEnabled
// false, so it is destination-bound, and the destination size does not change.
// The bake is lazy per pose (foeSheetEnsure), so it is spread over the first few
// poses rather than paid in one hitch.
//
// NOTE it is paid whether or not ASCII is on. asciiBlit is a post-process that
// reads the finished pane back, so the billboard is drawn the same either way -
// G only decides whether the detail survives.
const FOE_VSC = 4;

// The cars have the same problem in first person, and worse. bakeFpsSprites also
// rasters at 1 px per world unit, and a car is magnified HARDER than a sentry
// because you can get right up against one:
//        600 u  34 px  (downscaled)       80 u  117 px  x2.3
//        300 u  56 px  x1.1               40 u  234 px  x4.5
//        150 u  71 px  x1.4               20 u  468 px  x9.0
//
// But a car sheet is NOT the sentry's single shared one - it is keyed by mesh AND
// colour, so there is one per livery, and the frame is ceil(52*c.scale*vsc) with
// c.scale running to 1.5 in play. MEASURED on foot in the city, 7 cars present,
// 4 distinct mesh|colour sheets, frames 52/78/42/79 at vsc 1:
//        vsc | frames (4 sheets) | total
//          1 | 52/78/42/79       |  4.1 MB   <- what it was
//          2 | 104/156/83/157    | 16.3 MB
//          3 | 156/233/124/235   | 36.4 MB   <- here
//          4 | 208/311/165/313   | 64.7 MB
// So vsc 4 is cheap for the sentry (ONE shared sheet, 2.23 MB) and expensive for
// the cars - 65 MB of canvas. 3 is the compromise. Before raising it to 4, do the
// padding fix below instead: it buys about 4.6x and would put vsc 4 near 14 MB.
//
// AND IT IS ONLY PAID WHEN ASCII IS OFF. asciiBlit quantises the pane into glyphs,
// so the extra detail cannot survive it - there is no reason to hold a sharp sheet
// while G has ASCII on. carVsc() returns 1 in ASCII mode, the sheet key carries the
// vsc, and pressing G drops the cached sheets so only one set is ever in memory.
// The cost of that is a rebake when you toggle G, which is the right trade: you
// pay a hitch on a keypress instead of 20 MB all the time.
//
// Unlike the sentry's, a car sheet bakes all 64 frames AT ONCE (the sentry's is
// lazy per pose), so the hitch is real. If it bites, the cheap fix is not a lower
// vsc but the FRAME, which is SQUARE while a car is wide and flat. The mesh is
// 35.0 long x 18.2 wide x 11.0 tall, rotation radius R = 19.1, so every yaw fits
// in about 41x19 - and it is given 52x52. The car occupies roughly screen rows
// 21..35 of 52; everything above and below is empty. MEASURED saving from sizing
// the cell off the mesh the way foeSheetNew does for a figure: x3.95, flat across
// every vsc.
//        vsc | square (now) | tight  | tight frames
//          1 |      4.1 MB  |  1.0 MB | 41x19/33x15/53x30/49x28
//          2 |     16.3 MB  |  4.1 MB |
//          3 |     36.4 MB  |  9.2 MB |
//          4 |     64.7 MB  | 16.4 MB | 161x76/132x60/209x120/195x112
// So TIGHT AT VSC 4 (16.4 MB) costs less than half of SQUARE AT VSC 3 (36.4 MB).
// NOT DONE: ay = round(fh*0.62) is the contact patch the wheels stand on, so the
// anchor has to be rederived from the mesh at the same time or every car floats.
// The rule is foeSheetNew's: ay = fh - pad - R*ky*vsc, because a vertex at
// (0,0,0) lands exactly on ay and the draw does dy = ground - ay*s3.
const CAR_VSC = 3;

// -----------------------------------------------------------------------------
// 3d. THE SENTRY'S RIG - posing the voxel model (foe.js)
// -----------------------------------------------------------------------------
// The enemy is one voxel model carved from one drawing (tools/sprite_voxelize.py),
// so it has no animation of its own. Instead the faces are split into groups by
// where they sit in the model, each group is rotated about a pivot, and the result
// is baked like any other frame. Both views get it for free, because both bakes
// call the same posing function.
//
// LEGS ONLY for now. Arms are a worse bet on this model: the sentry was drawn with
// its arms against its body, so the carve merged them into the torso slab and an
// "arm" group would drag part of the chest with it. Legs sell a walk anyway.
//
// Measured off sentry@96: the model is 22.0 tall, 12.4 wide, 4.4 deep; the legs
// part below z = 11. If a future enemy is a different shape, these move.
const FOE_RIG = {
  POSES:     6,      // frames in the cycle. 6 reads at the sizes this draws at
  YAWS:     16,      // directions baked per pose. The cars use 32, but a car turns
                     // constantly and is read at speed; a sentry turns rarely and
                     // is 9 character rows tall, where 22.5-degree steps are not
                     // visible. Bake cost is POSES x YAWS x faces, so this halves
                     // it - raise it if a turning sentry ever looks like it pops.
  HIP_Z:     11.0,   // world units: the height the legs swing about
  KNEE_Z:     6.5,   // ...and the height the shin folds back at
                     //
                     // THESE TWO ARE DEFAULTS, AND THEY ARE THE SENTRY'S. See
                     // BY below: they are joint positions, so they only fit a
                     // figure built in the sentry's proportions.
  BY: {              // per-model overrides, keyed by the SPRITEVOX name's prefix
    // Measured off each pack's own skeleton (the bone's world height at the
    // pose that was carved, scaled to the 22-unit figure), not guessed:
    //
    //                   hip                knee
    //   FOE_RIG        11.00  (50.0%)      6.50  (29.5%)
    //   samurai        12.24  (55.7%)      6.29  (28.6%)
    //   droid          13.60  (61.8%)      7.89  (35.9%)
    //
    // The samurai's knee lands within 0.2 of the default, which is why he
    // walks acceptably on it and why nobody noticed this until the droid.
    // The droid is long-legged and high-hipped - 61.8% against a human's ~53%
    // - so the default pivots his thigh 2.6 units BELOW his hip and folds his
    // shin 1.4 units below his knee: he breaks mid-thigh and mid-shin, where
    // he has no joints, while his real ones stay rigid. That is the "weird"
    // walk, and no amount of SWING/KNEE tuning fixes it, because the fault is
    // WHERE it bends and not HOW FAR.
    // HOLD: roles this model carries BELOW its hip that are not legs, on top
    // of the always-gear `tyre`/`lamp`. Raising the droid's HIP_Z to his real
    // joint put his PELVIS (`metal`, z 12.19..14.93) across the split line, so
    // the rig halved it at y=0 and swung the halves opposite ways - his hips
    // visibly tore apart in the stride poses. His pelvis is one body, so it
    // rides with the torso. `metal` is his pelvis and nothing else; the sentry
    // is full of `metal` and must keep swinging it, which is why this is
    // per-model and not another global gear role.
    droid:   { HIP_Z: 13.60, KNEE_Z: 7.89, HOLD: ['metal'] },
    // THE SAMURAI IS DELIBERATELY NOT HERE. His measured joints are
    // 12.24 / 6.29, so an entry would be defensible - but his walk was tuned
    // against the default and signed off (the stance/plumb work on
    // 2026-12-22), and his knee is within 0.2 of KNEE_Z anyway. Giving him his
    // hip would lengthen his stride about 11% for nobody's benefit. Add it
    // only if someone asks for his walk to change.
  },
  SWING:     0.35,   // radians at the extreme of the stride (20 degrees)
  KNEE:      0.50,   // radians the knee folds at mid-swing (29 degrees).
                     // Not decoration: with a straight leg the cycle is a pure
                     // scissor, and sin() sampled at POSES points then gives
                     // mirror-image duplicates - 6 poses that are really 3. The
                     // knee bends only on the leg swinging FORWARD, which breaks
                     // that symmetry and makes every pose distinct.
  STRIDE:    26,     // world units walked per FULL cycle - this is what stops the
                     // feet skating, so it belongs with WALK_SPD, not with a timer
  WALK_SPD:  30,     // units/s when a sentry is walking (the player walks at 46)
  WARM:       1,     // sheet CELLS (one pose at one yaw) baked per frame in the
                     // background, by foeWarm.
                     //
                     // MEASURED, and the reason the whole mechanism exists: a
                     // sentry's sheet is 643 ms and one POSE STRIP is ~110 ms.
                     // A strip a frame is what this used to fill, so six strips
                     // landed on six consecutive frames the first time a sentry
                     // walked into view - half a second of screen at 9 fps. The
                     // user hit exactly that and called it a freeze (2026-11-23).
                     //
                     // A CELL is ~7 ms. Measured over 240 real on-foot frames
                     // with a sentry walking at the camera (harness baseline
                     // 12.7 ms/frame), counting frames over 25 ms:
                     //    WARM=1   worst 38 ms    7/240
                     //    WARM=2   worst 44 ms   32/240
                     //    WARM=3   worst 46 ms   31/240
                     // 1 it is: four times fewer long frames, and the ceiling is
                     // one background cell plus at most one the draw path pulls
                     // on demand either way. Filling slower costs nothing that
                     // can be seen, because a cell missed is one 7 ms frame and
                     // not a stall. Do not raise this to fill the sheet sooner.
};

// -----------------------------------------------------------------------------
// 3e. THE SENTRIES: THEIR AI, AND HOW MANY THERE ARE
// -----------------------------------------------------------------------------
// The rules, all the user's and all settled (HANDOFF 2026-11-09), so that nobody
// re-litigates them from the code:
//   * scattered over the whole city, not spawned at a point
//   * each one is on its OWN. Shooting one does not turn the others on you
//   * they IGNORE you to begin with. That is the comic's rule, not a stub: he is
//     an old model and the city's guards are beneath caring
//   * being shot is what provokes one - that one, nobody else
//   * a provoked sentry FOLLOWS you, and NEVER shoots (asked and settled: the
//     brief's "they just follow you for now" is the rule, in the car and out of it)
//   * it gives up when you get far enough away, and then ignores you again
// The sentries' gun (his rules, 2026-11-10): only a sentry that is after you
// fires - one you provoked, or a bunker guard - at you on foot AND at your car.
// Visible energy bolts, slow enough to sidestep, and every shot is telegraphed:
// it stops, a glow builds at its gun hand for WINDUP, then it fires.
// Range = the cars' guns (430 u/s for 1 s). Slow and weak for now, on purpose.
// A pistol round that finds a sentry chips it: a miniature explosion at the exact
// point it hit - a small flash ring and N chips of its plating flying off and
// falling - on top of the white hit-flash it already had. His spec: "a smaller
// scale explosion, with less effects, like only 3 things coming out".
// where a sentry's death blast is centred: the torso, not the feet (his ask, 2026-11-10)
const FOE_BLAST_Z = 15;                  // FOE.H is 22; the bolts leave at 16
const FOE_CHIP = {
  N:      3,                              // chips per hit
  COL:    ['#d9dee8', '#9aa3b4', '#ffe9a8'],   // its plating, darker plating, one hot fleck
  SPD:    [35, 80],                       // units/s outward
  UP:     [25, 60],                       // units/s upward
  LIFE:   [0.3, 0.55],                    // seconds
  SIZE:   1.6,
  RING:   9,                              // the flash ring grows to this radius
  RING_T: 0.16,                           // over this long
};
const FOE_GUN = {
  RANGE:   430,          // units - the same reach as a car's gun
  SPD:     180,          // units/s: you walk 46 and run 92, so a sidestep clears it
  WINDUP:  0.6,          // seconds of glow before the shot: the tell
  REST:    [2.6, 4.0],   // seconds between shots, rolled each time
  DMG_WALK: 3,           // on foot (WALK_HP 50)
  DMG_CAR:  5,           // on a car or the truck
  MUZZLE_Z: 16,          // where the bolt leaves: the torso (FOE.H is 22). 11 read as the hip
  COL:     '#ff3b8b',    // hot pink: nothing else in the game is this colour
  GLOW:    '#ffc2e0',
};
// -----------------------------------------------------------------------------
// 3c-ii. THE DATACENTER'S TURRETS (foe.js turretThink/turretGun, index.html
// dcTurrets/dcRelease). Two emplacements, two weapons, and they do not walk.
// -----------------------------------------------------------------------------
// A turret is a FOE RECORD with `turret` set, not a kind of its own: that way the
// bolt collision, the blast splash, foeDamage, the hit flash, the billboard list
// and the floor's own ownership of its bodies all work on it unchanged. What it
// does NOT get is the walk rig - a turret has no legs to swing - and foeThink
// hands it straight to turretThink before any of the pathing runs.
//
// THE TELL IS THE WHOLE DESIGN. Neither of these can be out-run (a bolt travels
// 180 and a walk is 46), so the only answer to a turret is cover, and the only
// way cover can be an answer is if you get warning. WINDUP is that warning, and
// it is longer on the dangerous one.
const TURRET = {
  RISE:     1.2,    // seconds to come up out of the hatch. It is drawn by CLIPPING
                    // the sprite to the part that has cleared the floor, so the
                    // barrel comes up first and there is no second model to carve.
  TURN:     1.7,    // rad/s it can traverse. Slower than a sentry can turn its
                    // whole body (FOE_AI.TURN 3.2) - it is a mount, and that
                    // difference is what makes walking round one worth trying.
  TRACK_LOST: 0.8,  // seconds it keeps swinging after losing sight of you, so
                    // ducking behind a corner does not freeze it mid-turn (which
                    // reads as a bug) but also does not let it follow you blind.
  BLAST_Z:   10,    // where the wreck goes off, above the floor
  FADE:    1100,    // the same fog distance the car and sentry billboards use
  // ---- BEING RUN OVER. A sentry is a man standing in the road: FOE.RAM is 0.9
  // damage per unit/s, so anything over ~100 u/s kills one outright, and the
  // user is happy with that ("the sentries are ok the way they are"). A turret
  // is an armoured emplacement bolted into the floor, and dying to one pass of
  // the bumper made it read like a traffic cone. His number: "the turrets
  // should not be destroyed as easily, maybe they CAN be destroyed, but only
  // after the car rams them like 3 or 4 times".
  //
  // So a ram on a turret costs a FIXED FRACTION OF ITS OWN HP, and not FOE.RAM's
  // damage-per-unit-of-speed. The reason is that a COUNT is what he asked for,
  // and a count only means anything if it does not depend on how fast you
  // happened to be going. It also makes the two kinds read the same, which they
  // would not on a flat damage number: the energy gun has 150 hp and the missile
  // rack 240.
  RAM_LO:   0.26,   // of max hp for a ram at FOE.RAM_MIN (40 u/s): 4 rams
  RAM_HI:   0.34,   // ...up to this at CAR_TOP (232 u/s): 3 rams. CLAMPED there,
                    // so no amount of boost ever brings it down to 2 - "3 or 4"
                    // is the whole range, and the fourth is the slow driver's.
  RAM_GAP:  0.45,   // seconds before the same turret can be rammed AGAIN, and the
                    // reason the count is a count. foeRam runs every frame, and a
                    // turret no longer skates out of reach when you hit it, so
                    // without this one long contact would spend all four rams in
                    // a tenth of a second. Long enough to have to back up and
                    // come round again; short enough not to feel like a cooldown.
  WARM:       1,    // sheet cells of ONE sheet baked per frame in the background
                    // (foe.js turretWarm; a turret's sheet is one pose, so a cell
                    // is a yaw). MEASURED: 32 yaws of turret-02 in one go is
                    // ~400 ms and a visible freeze. At 2 a frame the worst frame was
                    // still 66 ms; at 1 it is ~33 ms, and both sheets - 64 yaws
                    // between them, one sheet a frame - are full in 64 frames, which
                    // is 1.07 s and fits inside the 1.2 s RISE that dcRelease starts
                    // them under. A turret that becomes visible before its yaw is
                    // baked still gets that one yaw on demand, so this is a
                    // smoothing budget and not a correctness one.
  YAWS:      32,    // directions baked per turret KIND (not per turret: eleven on a
                    // floor share one sheet). The sentry gets 16 because its sheet is
                    // also six walk poses deep and it turns rarely; a turret has one
                    // row and nothing else to spend the bake on, and a traversing
                    // mount popping between headings is the one artefact it can show.
  KINDS: {
    // ---- 1: THE ENERGY GUN. His brief: "faster than the sentries projectile,
    // and also smaller". FOE_GUN.SPD is 180 and its bolt draws at radius 3.2;
    // this is 340 and 1.7, so it is nearly twice the speed at half the size.
    // That combination is deliberately hard to dodge ON PURPOSE and paid for
    // with the shortest windup-to-damage ratio of anything in the game: it
    // chips you, where the missile takes a bite.
    // r / hitR / shotR override FOE.R (6), FOE.HIT_R (8) and FOE.SHOT_R (9), which
    // are all measured off a sentry about 12 wide. These things are not: the
    // missile rack's base ring alone is 35 across, and at the sentry's numbers you
    // could stand inside one and shoot past it.
    1: { vox:'turret1@64', col:'#8ea0bc', h:19, hp:150,
         // MEASURED off the carve, by role: the barrel is the one `lamp` part,
         // and its end cap is the 50 vertices at x = 22.5, y = 0.1, z 10.7..13.5.
         muzzle:{ fwd:22.5, side:0, z:12.2 },
         r:10, hitR:12, shotR:12,
         range:470, windup:0.45, rest:[1.5, 2.5],
         shot:{ kind:'zap', spd:340, r:1.7, dmgWalk:4, dmgCar:6,
                col:'#5de4ff', glow:'#e6ffff' } },
    // ---- 2: THE MISSILE RACK. "it is very dangerous" - so it is. 16 on foot
    // out of WALK_HP 50 is a third of you in one hit, and the blast means a near
    // miss still costs. What stops that being unfair is 1.2 s of smoke and noise
    // before it leaves the rail, and a missile slow enough off the rail to break
    // line of sight on. It also homes, so cover is the answer and running is not.
    2: { vox:'turret2@64', col:'#bdb5a6', h:27, hp:240,
         // the `tail` role IS the missiles, in two clusters: x 12.3..13.4,
         // |y| 10.5..14.2, z 14.8..19.1. One arm each side, so `side` is a
         // magnitude and turretGun alternates which arm it comes off.
         muzzle:{ fwd:12.8, side:12.2, z:16.7 },
         r:16, hitR:17, shotR:18,
         range:540, windup:1.2, rest:[3.4, 5.4],
         // `spd` is the speed it LEAVES THE RAIL at. updateShots then accelerates
         // a missile by 260/s up to a hard 400, so 150 is true for about the
         // first second and wrong after that. `leadSpd` is what the intercept
         // is actually solved with - the cruise speed, not the launch speed.
         //
         // BE HONEST ABOUT THIS ONE: it was added on the theory that leading at
         // 150 was why the racks missed, and it was not. Measured over 16 shots
         // either way, 150 and 400 both land 88% for the same damage - once a
         // missile homes AND has a fuse, the launch angle stops mattering much.
         // It is kept because 150 is still the wrong number to solve with and
         // would matter the moment HOME is turned off, not because it bought
         // anything here.
         // `fuse`: a PROXIMITY FUSE, in units, for a rack shooting at a car.
         // The blast is 70 wide and the rack's whole design is that a near miss
         // still costs - but the only trigger a missile had was the cars'
         // 15-unit contact test, so one that passed 17 away (measured, over and
         // over) sailed by and did nothing. 34 is half the blast: at that range
         // explode's 1 - d/R falloff leaves about half the damage, so a near
         // miss costs less than a hit instead of costing nothing.
         shot:{ kind:'missile', spd:150, leadSpd:400, fuse:34, r:8,
                dmgWalk:16, dmgCar:34, blast:70,
                col:'#ffcf6a', glow:'#fff0c0' } },
  },
};
// 3c-iii. ROADSIDE TURRETS ON LEG 1 - AN EXPERIMENT, NOT A FEATURE.
// -----------------------------------------------------------------------------
// Six emplacements bolted to the shoulder of the run's first leg, to answer one
// question: can a turret built for a man on foot in a corridor hit a car doing
// 232? Set ON to false and the road is exactly as it was - nothing else in the
// game reads this block.
//
// WHAT THE NUMBERS ALREADY SAY, before you drive it. Both of these are worth
// knowing because they are properties of the mount, not of the tuning:
//
//   * NEITHER GUN LEADS ITS TARGET. turretGun fires at where you ARE, on
//     purpose ("a shot you can see coming is one you can get out of"). Against
//     a walker at 46 that is a near miss; against a car it is a guaranteed one.
//     The energy bolt flies at 340, so from its 470 range the flight alone is
//     1.4 s, and in 1.4 s you have moved 320 units sideways. The car is ~20
//     wide. It cannot hit you crossing - only coming at it or going away.
//   * THE MOUNT CANNOT KEEP UP. TURN is 1.7 rad/s. A car passing at
//     perpendicular distance d sweeps v/d rad/s, so the turret only tracks you
//     while d > 232/1.7 = 136 units. Hug the near shoulder and you are inside
//     that: it falls behind and fires at where you were. Take the far lane and
//     it holds you. That is the one thing you can test by steering.
//
// The prediction was that kind 1 would miss and kind 2 would land, because the
// missile homes. HALF WRONG, and the half that is wrong is worth knowing: a foe
// missile only homes WHEN YOU ARE ON FOOT. updateShots guards the foe branch
// with `if(onFoot)`, so against a car `best` stays null and the rack fires a
// slow dumb projectile - 150, which is slower than CAR_TOP 232, so one you have
// already passed can never catch you either. Cover is the answer to the rack on
// foot; in a car, speed already is.
//
// WHERE IT STARTED, so the three fixes below are not mystery knobs. Driving
// flat out (~210 u/s) past six turrets with nothing else alive, holding one
// lane the whole way, they landed NOTHING except in the two lanes that put the
// car within ~8 units of a turret - i.e. only when you were scraping it. Every
// other lane missed by 15-49 units against a 15-unit hit radius. Three separate
// things were wrong and each needed its own fix:
//
//   1. THE GUN DID NOT LEAD. turretGun fired at where you ARE. Fine against a
//      walker at 46; against a car at 210 it is a guaranteed miss. -> LEAD.
//   2. THE RACK COULD NOT HOME ON A CAR. updateShots only ever homed a foe
//      missile on the WALKER, so against a car it fired a dumb projectile that
//      launches slower than the car drives. -> HOME.
//   3. THE RACK HAD NO FUSE, and this was the big one. Even homing and leading,
//      a missile closed to 17 units, missed the cars' 15-unit contact test by
//      two, sailed past, fell outside the 0.9 rad homing cone and flew off at
//      400 for ever - carrying a 70-unit blast it never used. That is "the
//      missile turrets couldn't hit me in the car". -> `fuse` on the shot.
//
// WHERE IT ENDED, with all three in. Five lanes (-120..+120), one pass each:
//
//      LEG 1 end, the pair           17 shots   13 hit (76%)   avg 38 dmg/pass
//      LEG 2 end, two rows of two    30 shots   18 hit (60%)   avg 51 dmg/pass
//
// The car has 200 hp, so the two encounters together cost about 45% of it if
// you drive straight through - before the wave spawner. A hazard, not a wall.
const ROAD_TURRETS = {
  ON:     true,
  // LEADING. The whole reason the table above is a column of zeroes. With this
  // on, foe.js turretLead solves the intercept and the gun fires where you WILL
  // be; with it off these are the dodgeable corridor turrets, which on a road is
  // the same as scenery. It is a per-turret flag (f.lead) and not a change to
  // TURRET, because the datacenter's must keep firing at your feet: on foot the
  // dodge is the whole fight.
  LEAD:   true,
  // HOMING, separately - because lead alone does not save the missile rack. It
  // launches at 150 against a car doing 210+, so for most of a pass there is no
  // intercept to solve for and the perfect answer is still a miss. Homing is
  // what the rack was designed around; index.html's updateShots only ever
  // applied it to the walker, and this turns it on for the car too (gated on
  // the shot, so the plant and the square are untouched).
  //
  // ONE pass of all six, nothing else alive, a driver who just holds the
  // throttle and does not swerve. The car has 200 hp:
  //      LEAD off, HOME off    13 shots    0 hit (  0%)    0 dmg   200/200 left
  //      LEAD on,  HOME off    12 shots    6 hit ( 50%)   36 dmg   164/200 left
  //      LEAD on,  HOME on     13 shots    9 hit ( 69%)  180 dmg    55/200 left
  // So the middle setting is a hazard and the third is very nearly the whole
  // car - and that is before the wave spawner, which is still out there.
  HOME:   true,
  // Traverse override, rad/s, or null for TURRET.TURN (1.7). A car at 210 going
  // past a turret 158 off the centreline sweeps 210/158 = 1.33 rad/s at closest
  // approach, so 1.7 is just enough to hold you - but leading moves the aim
  // point further ahead than you are, and the mount has to cover that too.
  TURN:   2.6,
  // ON THE ASPHALT, hugging its edge - and it HAS to be, which is the first
  // thing this experiment turned up. The obvious place for a roadside tower is
  // the verge, outside the barrier, and out there it is useless: in the run's
  // mode blockHitPoint calls everything past TRK.HW (ROAD_HW 180) solid, so the
  // barrier is between the muzzle and you and EVERY bolt dies on it the frame
  // after it is born. Measured at LAT 206: six turrets, five shots fired, five
  // killed at lat ~190 with the car 227-508 away, zero damage. A turret outside
  // the barrier is scenery.
  //
  // 158 puts the missile rack's body (r 16) at 142..174 and its outer launch
  // arm (side 12.2) at ~170, both inside the 177 the bolt is tested against,
  // and still leaves 284 of the 360-wide road clear to drive through.
  LAT:    158,
  // WHERE THEY STAND. `leg` is which straight (1 or 2) and `before` is how far
  // back from the END of it the row sits - not an absolute `s`, so these follow
  // RUN.LEG1 and RUN.LEG2 instead of having to be re-measured by hand the next
  // time a leg changes length. `side` is -1 / +1 across the road. (An absolute
  // `s` still works, for a one-off.)
  //
  // Both placements are inside RUN.QUIET, the 650 either side of the corner
  // where nothing SPAWNS. That is deliberate and not a clash: QUIET is the wave
  // spawner's rule, so the bend is the one stretch where a hand-placed gun has
  // the road to itself.
  AT: [
    // TWO as the first leg runs out, one of each kind: the corner is the place
    // you are slowest and least able to swerve, and meeting one of each here
    // teaches both weapons before leg 2 doubles up on them.
    { leg:1, before:260, kind:1, side:-1 },
    { leg:1, before:260, kind:2, side:+1 },
    // ...and FOUR at the gate end of leg 2, as two rows of two. 340 apart,
    // which is ~1.6 s at 210 - far enough to read as two ranks rather than one
    // wall, close enough that the second row opens up while you are still
    // inside the first's reach. Energy first, racks second: the cheap one
    // softens you and the dangerous one collects.
    { leg:2, before:760, kind:1, side:-1 },
    { leg:2, before:760, kind:1, side:+1 },
    { leg:2, before:420, kind:2, side:-1 },
    { leg:2, before:420, kind:2, side:+1 },
  ],
};

// 3c-i-b. THE SAMURAI'S SWING. He carries a katana and no gun, so his attack is
// a slash, and a slash needs frames the walk rig cannot make: FOE_RIG only bends
// legs about HIP_Z and KNEE_Z.
//
// WHAT ROTATES, and why it can be said this simply. The carve puts the katana
// and both forearms on `lamp`, and measured on samurai@144 the lamp faces leave
// an EMPTY BAND at y -2..+2: the sword arm sits at y -6..-2 (833 faces), the
// blade runs out to y -10.4 (576 faces), and the off hand is at y +2..+6 (898).
// So one lateral cut takes the whole sword side and can never catch the other
// arm. SIDE_Y is that cut.
//
// AND IT PIVOTS AT THE ELBOW, NOT THE SHOULDER. The forearm is `lamp` and tops
// out at z 14.7; the upper arm is `shadowed` and starts at 14.3. Swing about the
// shoulder and the forearm tears away from an upper arm that stayed put. The
// measured top of the sword-side forearm cluster - x -2.34, y -4.32, z 14.04 -
// IS the elbow, so rotating there leaves the joint closed.
//
// IT IS A VERTICAL CUT, and the first build had it horizontal on an argument
// that was simply wrong. The reasoning was "a flat sweep moves the blade ACROSS
// the silhouette, where there is room" - but he is 22 units tall and about 8
// wide, so the room is the other way, and a katana is not swung like a bat.
// The user's correction: "that is not how samurais hit. They hit with a
// vertical sword motion."
//
// A downward cut is TWO rotations, which is why CENTER exists. At rest the
// blade points out to his side (measured: the tip sits at x +8.3, y -10.4,
// which is 29.7 degrees off his forward axis). Tipping that over without
// squaring it first gives a sideways flail. So the sword side is first YAWED
// onto the centreline by a constant CENTER, and only then PITCHED through the
// cut - up over the head, down the middle.
const FOE_SWING = {
  ON:      true,
  VOX:  'samurai',   // model-name PREFIX that gets swing frames baked. The sheet
                     // is per MODEL, not per foe, so this cannot key off a flag
                     // on the body: the sentry must not pay +67% of a bake for
                     // four poses it can never show.
  POSES:      4,     // frames in the slash, appended AFTER the 6 walk poses, so
                     // pose 6..9 are the swing. Bake cost is POSES x YAWS x
                     // faces, so this is +67% of a sheet - paid lazily by
                     // foeWarm at FOE_RIG.WARM cells a frame, not up front.
  PIVOT_X: -2.34,    // the elbow, measured (see above). World units, model space.
  PIVOT_Y: -4.32,
  SIDE_Y:  -1.0,     // lamp faces with y BELOW this are the sword side. The gap
                     // runs -2..+2, so -1 sits in clean air: there is no face
                     // near it to flicker between arms as the carve resolution
                     // changes.
  PIVOT_Z: 14.04,    // the elbow's HEIGHT - the vertical cut needs it, the old
                     // horizontal one did not.
  CENTER:   0.52,    // radians of constant yaw that square the blade onto his
                     // forward axis before the cut. 29.7 degrees, measured off
                     // the tip at rest (x +8.3, y -10.4 against the pivot).
  RAISE:    1.85,    // radians the blade is lifted on frame 0: up and back over
                     // the shoulder. This is the TELL, the way FOE_GUN.WINDUP's
                     // glow is - you get a frame to read it before it lands.
  ARC:      2.55,    // ...then the cut, th = RAISE - ARC*k, so it finishes at
                     // -0.70: through the centreline and down past horizontal.
  HIT_AT:  0.60,     // fraction through the swing the damage lands, so the blow
                     // connects at the blade's fastest point and not on windup
  T:       0.44,     // seconds the whole slash takes. 0.55 first, then 20% off
                     // on the user's call - "make the arm movement be like, 20%
                     // faster". PURE PLAYBACK: the four frames are already baked
                     // and foePose only maps elapsed swingT onto them, so this
                     // costs no re-bake and does not touch the carve. At 0.44
                     // each frame holds ~0.11 s, about 6.6 ticks at 60 fps, so
                     // none of them is skipped. HIT_AT is a FRACTION, so the
                     // contact frame moves with it and stays at the blade's
                     // fastest point.
                     //
                     // It also shortens the whole cycle, T + CD, from 1.85 s to
                     // 1.74 - about 6% more damage a second. CD is the knob if
                     // the old rate is wanted back with the faster motion.
  REACH:     26,     // units it reaches - FOE_AI.STOP is 18, so he can hit from
                     // where he already chooses to stand, plus the blade.
  DMG_WALK:   7,     // on foot (WALK_HP 50). A guard's blow is 5 and a bolt 3:
  DMG_CAR:   12,     // a sword should be worth more than a bolt, and it has to
                     // be walked into range first.
  CD:      1.30,     // seconds between slashes
};

const FOE_AI = {
  CHASE_SPD: 52,    // units/s once provoked. He WALKS at 46 and RUNS at 92, so a
                    // sentry out-paces a stroll and loses a sprint - which is the
                    // whole reason GIVE_UP means anything. The rig does not care
                    // what this is: the walk phase runs on DISTANCE, so the feet
                    // keep still against the ground at any speed.
  TURN:     3.2,    // rad/s its heading can swing, so it arcs round a corner
                    // instead of snapping to face you
  NEAR:     170,    // inside this, with nothing in the way, it comes straight at
                    // you instead of following the street grid (aiCity's number)
  STOP:      18,    // ...and stops here, at arm's length, rather than treading on you
  GIVE_UP:  900,    // loses you past this. The pistol reaches 1600, so you can
                    // always start a fight from outside the range it will follow
                    // you to - which is what makes the first shot a decision.
  LOSE_T:    1.2,   // but only once it has been that far away for this long. THIS
                    // is the anti-flicker, not a second wider radius: a radius
                    // still flickers when you jog along its boundary, where a time
                    // debounce cannot. And giving up is one-way - only another
                    // bullet re-provokes it - so afterwards there are no two
                    // states left to oscillate between.
  STUCK_T:   1.0,   // provoked, but gone nowhere for this long: shoulder past
  STUCK_D:   10,    // "nowhere" being less than this far in that time
};

// How many there are, and where they stand. Density is drawn PER CITY BLOCK from
// a normal distribution rather than laid down at a flat rate, so some blocks are
// busy and most are empty. Deliberately thin to start - the user's words were
// "make it small for now, otherwise it will be crowded" - and MEAN is the one
// number to raise.
//
// A block is one BSP lot, ~500-750 units a side, and a chunk of city holds about
// 14 of them per side. MEAN 0.22 with SD 0.80 rounds and clamps to roughly: six
// blocks in ten empty, three with one sentry, one with two or three.
const FOE_POP = {
  MEAN:      5,    // sentries per block, on average. THIS IS THE KNOB: it is the
                   // only number that changes how many there are. Measured along
                   // the road, averaged over four spots (live = bodies within
                   // KEEP, view = most visible in one first-person look):
                   //    MEAN  MAX | live  nearest  <300  <600  in one view
                   //     0.4   3  |  15     256     1.3   2.3      7
                   //     0.8   3  |  20     293     1.3   3.0      8
                   //     1.2   4  |  24     277     0.8   2.8     11
                   //     1.8   5  |  38     253     1.8   4.8     16
                   //     2.5   6  |  60     249     3.3   8.0     23
                   //     3.5   8  |  80     190     5.0  11.0     28
                   //     5    12  | 148     200     3.5  14.3     28   <- here
                   //    25    60  | 377     180    (a swarm - see below)
                   // The rows up to 3.5 were taken at ROADSIDE 0.6; the MEAN 5
                   // row is at 0.45, which is why its <300 is LOWER than the
                   // 3.5 row's even though it has twice the bodies - a smaller
                   // share of them is standing on the frontage. Compare rows
                   // only at equal ROADSIDE.
                   // Below ~1.2 the curve is flat and noisy: at those rates the
                   // few blocks near the road dominate and luck decides. Raise
                   // MAX with it or MAX becomes the real limit (see below).
                   //
                   // THE CITY-CENTRE SET, measured and kept for when the centre
                   // gets its own density: MEAN 25, SD 8, MAX 60, ROADSIDE 0.2.
                   // That is ~377 live, ~190 in one view, nearest ~180, and it
                   // costs 0.28 ms of a 16.7 ms frame. Every number in that set
                   // has to move together - see SD, MAX and ROADSIDE below.
  SD:      1.6,    // the spread about it, in the SAME units as MEAN - so it has
                   // to be scaled WITH it or the distribution quietly dies. At
                   // MEAN 2.5 an SD of 0.8 is a 33% spread and blocks really do
                   // differ; leave SD at 0.8 and raise MEAN to 25 and it is a 3%
                   // spread - every block gets exactly 25 and "some blocks busy,
                   // some empty" is gone, replaced by a flat rate. Rounded and
                   // clamped at nought, and at a low MEAN that clamp is what
                   // leaves most blocks empty (the curve's whole left half lands
                   // on none). At a high MEAN nothing reaches nought and no
                   // block is ever empty - unavoidable, and the right look when
                   // the fiction is a city swarming with guards.
  MAX:      12,    // never more than this on one block. NOT a second density
                   // knob - it is a ceiling, and a ceiling only does something
                   // while it is being hit. Swept on its own at MEAN 2.5:
                   //    MAX | live  nearest  <600  in view   blocks at the cap
                   //      2 |  43     250      5.5    14            87%
                   //      3 |  55     245      7.0    19            56%
                   //      4 |  60     249      8.0    22            10%
                   //      5 |  60     249      8.0    23             1%
                   //      6 |  60     249      8.0    23             0%   <- here
                   //     8+ |  60     249      8.0    23             0%
                   // So above 5 it is identical: raising it further is a no-op,
                   // and the only thing it can do is HOLD DENSITY BACK. The rule
                   // of thumb is that MAX stops mattering past about
                   // MEAN + 3*SD; below that it quietly caps MEAN, which is why
                   // the old MAX of 3 made MEAN stop answering past ~1.5.
                   // Leave it slack and treat MEAN as the only dial.
  SEED:   4231,    // its own seed, NOT CITY_SEED: changing the city's layout seed
                   // should not also shuffle where its guards are standing
  KEEP:   1800,    // a sentry gets a BODY inside this radius of you...
  DROP:   2400,    // ...and loses it past here. A RADIUS, not a band of chunks:
                   // a chunk is 1400 long but the city's whole 4000-unit width,
                   // so giving a body to a whole chunk spent twenty sentries in
                   // twenty-six three thousand units out to the side, in blocks
                   // nobody will ever walk down. Both sit outside the 1500-unit
                   // billboard cull so nothing appears while you are looking at
                   // it, and DROP > KEEP so the boundary cannot thrash.
  TRIES:    14,    // tries at finding a pavement spot on a block before giving up.
                   // Higher than it looks like it needs to be because GAP makes
                   // a crowded block reject most rolls; when it does run out,
                   // that sentry is skipped, which is what caps density at what
                   // the pavement can actually hold.
  GAP:      16,    // closest two sentries may be placed, world units. A sentry is
                   // 12 wide, so below ~12 they overlap and above ~20 a busy
                   // block starts refusing most of its draws.
  ROADSIDE: 0.45,  // share that stand on the block's ROAD-FACING edge rather than
                   // anywhere on its perimeter. Not decoration - see foeSpot: a
                   // block has four pavement edges and only one faces the
                   // highway, so picking uniformly hides three sentries in four
                   // down streets the player never walks. At 0 they are
                   // invisible however high MEAN goes.
                   //
                   // IT TRADES OFF AGAINST MEAN, and the two must move in
                   // OPPOSITE directions. At a low MEAN it has to be high or you
                   // meet nobody (0.6 at MEAN 2.5). At a high MEAN it has to come
                   // down or the frontage packs shoulder to shoulder and the
                   // city reads as a guard of honour lining the route - at
                   // MEAN 25 that is exactly what 0.6 looks like, and 0.2 gives
                   // the same 377 sentries as scattered knots along the street.
                   // Compare .shots/extreme-mean-25.png (0.6) with
                   // .shots/extreme-roadside-0.2.png (0.2). At the MEAN of 5 this
                   // sits between the two, nearer the low-MEAN end.
};

// -----------------------------------------------------------------------------
// 3f. THE MOVING SENTRIES - a SEPARATE population from the standing ones
// -----------------------------------------------------------------------------
// His rule: the standing sentries (FOE_POP) stay exactly as they are, and the
// movers are a completely separate sample with their own knobs. Nothing here
// reads FOE_POP, and turning FOE_WALK.ON off leaves the standing city untouched.
//
// WHY THIS IS CHEAP - and it is the whole design. A mover's position is a PURE
// FUNCTION OF THE CLOCK, not something we integrate frame by frame:
//
//     route = an arc of its block's pavement ring (two distances along it)
//     position(t) = ringPoint(ring, lerp(s0, s1, pingpong(t)))
//
// That buys four things at once:
//   * NO PATHFINDING. The ring is the same line foeSpot already stands sentries
//     on, so it is pavement by construction. FLOW is no use here anyway - it
//     points at the player and its clearances are a CAR's.
//   * NOTHING TO SIMULATE OFF SCREEN. A mover with no body is one plan entry and
//     costs zero: we do not step it, we EVALUATE it when it comes into range.
//     His question - "if the thing is not on screen, why bother" - is answered
//     by never running it at all rather than by running it and hiding it.
//   * NO TELEPORT ON RETURN. Walk away and come back and the schedule says where
//     it should be at this instant, whether or not anyone was watching. The
//     standing sentries get this for free because they never move; the movers
//     get it because the clock, not the frame, is what moves them.
//   * NO DRIFT, NO STUCK, NO COLLISION. There is nothing to wedge against a wall,
//     so none of foeCollide / foeStuck / foeSeparate runs for a mover on duty.
//
// The only stateful part is being SHOT: a provoked mover leaves its schedule and
// chases on the normal FOE_AI path, then rejoins the route when it gives up.
// 3e-ii. THE FIRST-PERSON BUFFER'S RESOLUTION, and the SAMURAI SQUAD.
// -----------------------------------------------------------------------------
// RC_SCALE is the fraction of the pane the raycaster renders at. It has been 0.5
// since the start - "half-res offscreen, blitted 2x: chunky on purpose" - and on
// the walls and the road that chunk IS the look. It is not the look on a
// FIGURE. Measured in voxel-model-viewer.html: at 0.5 the pane is 320x90, the
// 22-unit samurai is drawn about 84x92 px and the ASCII pass folds that into
// 2x3 cells, so the whole figure is ~28 characters tall and his armour is mush.
// At 1.0 the pane is 640x180, he is ~185 px and ~60 characters, and the plates,
// the kabuto and the blade all read. The user's call, from the viewer: "at 2x
// the samurai is PERFECT".
//
// THE COST IS REAL, IT IS QUADRATIC, AND IT IS BIG. Measured ON FOOT in the
// city, 300 frames, headless (raycast + game logic; the real blit is on top):
//
//     RC_SCALE 0.5   320x180    57,600 px   17.3 ms/frame
//     RC_SCALE 1.0   640x360   230,400 px   52.3 ms/frame
//
// Three times the frame, and 52 ms is ~19 fps. Measure it FROM THE WALKER: the
// raycaster is his view, so timing it from the car shows 2.8 vs 2.9 ms and
// tells you nothing - a 4% difference across a 4x pixel count is the tell that
// it was never running.
//
// Worth knowing before turning this up: on foot in the city the pane is already
// PANE_FULL, so 0.5 is 320x180 - TALLER than the 320x90 the model viewer calls
// 1x. The game's first-person view is not as coarse as the viewer's default
// makes it look, and most of what a figure gains comes from FOE_VSC (already 4)
// rather than from here.
//
// SO IT STAYS AT 0.5. The user's call once the cost was measured: "lets keep
// the RC_SCALE at 0.5 then, so we don't suffer with that". 1.0 is a real option
// and the code path is live - it is one number here and nothing else - but it
// is not worth three times the frame for a figure the player mostly sees from
// a car. Raise it if the budget ever allows.
const RC_SCALE = 0.5;

// The samurai himself. He is NOT a sentry variant: he is a second figure with
// his own carve (tools/figures/samurai.json, from a Sketchfab FBX by way of
// tools/fbx_skin.py), and foe.js already keys meshes and sheets by SPRITEVOX
// name, so spawnFoe's `vox` argument is all it takes to field him.
// 3e-i-b. WHAT THE CITY'S POPULATION IS MADE OF.
//
// For a long time every planned enemy in the city was a sentry, because a
// sentry was the only model. There are three now, so the standers (FOE_POP)
// and the walkers (FOE_WALK) draw from this instead of all being the same man.
//
// PICKED BY HASH, NOT BY THE PLANNER'S RNG. foeChunkPlan and walkChunkPlan lay
// their people out from a seeded stream, and drawing one more number from it
// per person would shift every position after it - the FOE_POP.SEED rule that
// CITY_SAMURAI/BEARS/DROIDS each keep their own stream to avoid. The model is
// hashed from the plan KEY instead, so it is stable for a given spot across
// unload and reload, and adding or reweighting models moves nobody.
//
// W is a relative weight, so these do not have to sum to anything. A model
// whose carve is not loaded is skipped and its weight shared out among the
// rest, which is what keeps this safe to edit without touching index.html.
const FOE_KINDS = {
  ON: true,
  LIST: [
    { VOX: 'sentry@96',   W: 3 },  // still the common one: he IS the city's guard
    { VOX: 'samurai@144', W: 1, MELEE: true },  // katana, not a bolt - see FOE_SWING
    { VOX: 'droid@144',   W: 1 },
  ],
  // The quest squads are deliberately NOT mixed: the bunker's ring and the
  // datacenter picket are formations, and a formation of three different
  // bodies reads as a crowd rather than as a guard detail. They stay sentries.
  GUARDS: false,
};

const CITY_SAMURAI = {
  ON:     true,
  VOX:    'samurai@144',  // the middle carve. 96 loses the lamellar banding at
                          // this pane size and 192 is 28k faces for detail the
                          // sheet bake cannot show - see HANDOFF's res ladder.
  COUNT:     4,           // how many walk the first blocks of the city
  BLOCKS:    6,           // ...spread over this many of the nearest blocks, so
                          // they are a presence and not a conga line
  SPD:    30.0,           // units/s round their block. FOE_WALK's movers run on
                          // their own reasons and speeds; these just patrol.
  SEED:   5521,           // their own stream, so adding them does not reshuffle
                          // the movers or the standers (the FOE_POP.SEED rule)
};

// 3e-iii. THE SECURITY DROIDS, the other crowd at the gate.
//
// tools/figures/droid.json -> assets/enemies/droid-*.js. Carved from a pack
// whose pose lives in ANIMATION CURVES rather than in its bones, so the base
// mesh is its standing idle, sampled at 10.0s (see the recipe's _input note).
// He walks on FOE_RIG like everything else here - the pack's own 1.167s walk
// cycle is NOT what you see in game, only in .shots/droid-anim.html.
const CITY_DROIDS = {
  ON:     true,
  VOX:    'droid@144',    // the detailed carve: 8,610 faces against the 96's
                          // 3,597, and at 324 KB still half the samurai's 144
  COUNT:     4,
  BLOCKS:    6,
  SPD:    34.0,           // longer legs than the samurai's 30, so a shade faster
  SEED:   4409,           // his own stream (the FOE_POP.SEED rule)
};

// 3e-iv. THE PINK BEARS - the first foe that is ARTWORK and not a model.
//
// No mesh, no carve, no bake: assets/pink-bear-sprite-sheet.png is a 16-cell
// hand-drawn turnaround, packed by tools/sprite_sheet_2d.py into
// assets/enemies/bear-2d.js and drawn by foe.js's foeSpriteSheet(), which
// hands the billboard the same {cv, n, fw, fh, vsc, ax, ay} a baked voxel
// sheet has. Everything downstream - the hit flash, the fog, the ASCII pass,
// the driving pane - is the shared path.
//
// WHAT A TURNAROUND CANNOT DO. It has 16 yaws and ONE pose. There are no leg
// frames, so FOE_RIG has nothing to swing and a walking bear would glide along
// perfectly upright. FOE_SPRITE_BOB below is the cheap stand-in; real walk
// frames would have to be drawn, 16 yaws x N poses, and nothing here can
// invent them from one picture.
//
// OFF SINCE 2026-12-24, and off by removing him rather than by deleting the
// machinery: the experiment worked, the bear just is not in the game. TO BRING
// A 2D FOE BACK, two steps, because one is not enough:
//   1. set ON below (and SPRITE, if it is not the bear),
//   2. add its <script> back to index.html - the art is NOT loaded now, so ON
//      alone gets you nothing and foeSpriteSheet() quietly returns null.
// Everything else is still in place and still tested: the packer
// (tools/sprite_sheet_2d.py), the draw path (foe.js foeSpriteSheet /
// foeSpriteCol and the branches in drawFoeBillboard and drawFoe2D), the
// spawner (cityBears), and tools/selftest_bear.js, which covers the whole path
// whether this is on or off.
const CITY_BEARS = {
  ON:     false,
  SPRITE: 'bear',         // the FOE_SPRITES key, NOT a SPRITEVOX one
  COUNT:     4,           // same four-at-the-gate staging as the samurai
  BLOCKS:    6,
  SPD:    24.0,           // a little slower than the samurai's 30: he is squat
  SEED:   8807,           // his own stream (the FOE_POP.SEED rule again)
};
// How far a 2D foe rises on the ball of his stride, in WORLD units, scaled by
// distance like everything else. 0 turns it off. Small on purpose: a sprite
// with no leg frames that bounces hard reads as a bug, not as walking.
const FOE_SPRITE_BOB = 0.55;

const FOE_WALK = {
  ON:     true,    // false = no movers at all; the standing city is unaffected
  MEAN:      5,    // movers per block, on average. THE KNOB, and it is its own.
                   // Doubled from 2.5 on 2026-11-10 ("too few of them"), which
                   // makes it equal to FOE_POP.MEAN - so the city is now a true
                   // half-and-half: as many walking as standing.
  SD:      2.0,    // same units as MEAN, so it HAS to be scaled WITH MEAN - this
                   // went 1.0 -> 2.0 with the MEAN above. Leave it behind and the
                   // spread shrinks in relative terms until every block gets the
                   // same number; see FOE_POP.SD for what that looks like at 10x.
  MAX:      16,    // ceiling per block; a no-op only while it is SLACK, and slack
                   // means above about MEAN + 3*SD. At MEAN 5 / SD 2 that is 11,
                   // so the old 8 would have quietly capped the doubling and made
                   // MEAN stop answering - exactly the trap FOE_POP.MAX documents.
  SEED:   9173,    // its own seed: the movers are not a reshuffle of the standers
  KEEP:   1800,    // gets a BODY inside this radius...
  DROP:   2400,    // ...and loses it past here. Same reasoning as FOE_POP's.
  LANE:   0.25,    // where the walking lane sits across the pavement, as a
                   // fraction of CITY_STYLE.PAVE from the lot edge. The standers
                   // are at 0.5 (the middle), so 0.25 puts the movers on the KERB
                   // side and keeps them mostly out of each other. The pavement
                   // is only PAVE wide and a sentry is 12, so they still brush
                   // past - which is what people walking a street do.
  SPD:      26,    // units/s on duty, before the reason's multiplier. Below
                   // FOE_RIG.WALK_SPD (30) on purpose: 30 is a sentry WALKING AT
                   // you, and a commute should not look as urgent as a pursuit.
  ARC0:    900,    // shortest route along the ring. Raised with ARC1 so the whole
                   // DISTRIBUTION moves up, not just its top end: leaving ARC0
                   // low only lengthened the long routes and left the median at
                   // 2.6x when the ask was 4x.
  ARC1:   2600,    // ...and longest. Drawn per mover, then clamped by ARC_MAXF.
                   // MEASURED (552 blocks, 1403 routes): the pavement ring of a
                   // block is 1166 units round at the smallest, 1912 median,
                   // 2894 at the biggest. So ARC1 is the ONLY thing that limits
                   // route length until it passes about 520 - at ARC1 520 the
                   // ARC_MAXF clamp fired on 0 of 1403 routes. Raise this to get
                   // longer walks; raise ARC_MAXF too if you want them longer
                   // than half a block.
  ARC_MAXF: 0.90,  // ...but never more than this fraction of the ring. THIS IS THE
                   // REAL CEILING on a ping-pong route, not ARC1: a route lives on
                   // ONE block's ring, so it physically cannot be longer than that
                   // ring. 2026-11-10, asked for "4x bigger": the median ring is
                   // 1912, so 4x the old median (521 -> 2084) is longer than a
                   // whole lap of a median block and cannot exist. 0.90 is as far
                   // as it goes - the mover walks nearly all the way round and
                   // comes back. To go beyond this a route has to CROSS A STREET
                   // onto the next block, which is new machinery (see HANDOFF).
                   // A mover that should circle without reversing gets `loop`.
  PAUSE:   1.6,    // seconds stood still at each end before turning round
  // A route that does not fit is TRIMMED, not thrown away - throwing it away
  // throws away the mover with it. These are the fractions of the drawn arc it
  // tries, in order, and the shortest arc worth having.
  SHRINK: [1, 0.72, 0.5, 0.34, 0.22, 0.14],
  ARC_MIN:  70,    // below this a "route" is just standing about: reject it and
                   // let the block keep one fewer mover
  REJOIN_T:  6,    // seconds a mover may spend walking back to its round after
                   // being shot at, before it just snaps onto the schedule. It
                   // hurries back at FOE_AI.CHASE_SPD, which MUST stay above the
                   // fastest mover (SPD * the biggest reason multiplier) or it is
                   // chasing a schedule that runs away from it and never arrives.
  SAMPLE:   20,    // route validation step: every this many units along the arc
                   // must be pavement, or the route is rejected. Corners are the
                   // reason - on a small block the inset corner lands inside the
                   // building footprint (the same hazard foeSpot guards against).
  // WHY each one is walking. Purely parameters - a reason is a weight, a speed
  // multiplier and a pause multiplier, so adding one is a line. `w` are relative
  // weights, normalised, so they do not have to sum to 1.
  REASONS: [
    // `loop: true` walks the WHOLE ring, one way, for ever - no turning round and
    // no pause. It is the longest route there is (a full lap of the block, 1166
    // to 2894 units) and the cheapest, because there is no ping-pong to work
    // out. It is also what policing actually looks like.
    { name:'POLICE',   w:0.35, spd:0.85, pause:2.0, loop:true },
    { name:'DELIVERY', w:0.25, spd:1.05, pause:2.5 },  // office kit, door to door
    { name:'REMOVAL',  w:0.15, spd:0.70, pause:3.0 },  // shifting the heavy stuff
    { name:'MILITARY', w:0.15, spd:1.45, pause:0.4 },  // the overlords' police
    { name:'SOCIAL',   w:0.10, spd:0.90, pause:4.0 },  // his joke, and it stays:
                                                       // two robots going nowhere
                                                       // slowly is free character
  ],
  // NOT BUILT YET, and each needs art or paired movement rather than a knob:
  // a carried box for DELIVERY, two sentries carrying one crate for REMOVAL, a
  // file of three for MILITARY, and a pair for SOCIAL. The schedule supports
  // them - give two movers the same route and a phase offset - but the sprites
  // and the pair-keeping do not exist. See HANDOFF.
};

// -----------------------------------------------------------------------------
// 4. ENEMIES AND THE SPAWNER
// -----------------------------------------------------------------------------
// One entry per model/colour. `size` is relative to the player's car, `hp` to
// ENEMY_HP_BASE, `pace` to the scroll speed. `from` is which end of the road they enter.
//   1 VULTURE  blue    BATEDOR - smaller, fast, fragile; comes up from behind,
//                                overtakes down one side, then turns on you
//   2 GRAVA    green   SOLDADO - normal size, the one that chases from behind
//   3 MANDIOCA yellow  TANQUE  - bigger, slow, fishtails, and explodes
const ENEMY_TYPE = {
  1: { kind:'batedor', size:0.80, hp:0.75, pace:1.10, from:'back'  },
  2: { kind:'soldado', size:1.20, hp:1.00, pace:1.00, from:'back'  },
  3: { kind:'tanque',  size:1.30, hp:1.00, pace:0.90, from:'front' }
};
// Difficulty climbs in waves: one wave per WAVE_DIST units driven. The gap
// between spawns starts at SPAWN_GAP0 s and shrinks SPAWN_GAP_WAVE s per wave,
// never below SPAWN_GAP_MIN (each gap is then jittered x0.7..1.3).
const WAVE_DIST      = 1400;
const SPAWN_GAP0     = 2.0;
const SPAWN_GAP_WAVE = 0.12;
const SPAWN_GAP_MIN  = 0.5;
// LEG 1 is the gentle leg. Elsewhere the spawner sends 72% of arrivals (at wave 1)
// from the FRONT, and every one of those is a yellow tanque driving at you. Here:
const LEG1 = {
  DENSITY:    0.5,     // share of the usual enemy count AND arrival rate (0.5 = half as many)
  FROM_FRONT: false,   // false: nothing comes from the front; the tanque comes up from behind
  // with FROM_FRONT false, the mix of what comes up behind: batedor, soldado, tanque
  BACK_MIX:   [0.35, 0.40, 0.25],
};
const PURSUE_SQUAD = 4;            // greens working the player at once; the rest queue
const BOMB_DMG = 46, BOMB_R = 96;  // what the yellow one lets go when it dies
const GUN_BURST = 4.0;             // seconds of fire an enemy gets
const GUN_REST  = 1.5;             // seconds before it can start again
const RAM_GAIN  = 1.7;             // how much harder a rear-ender shoves the player
const RAM_COAST = 1.0;             // seconds the cruise control lets that boost run
const FLANK_OFF = 78;              // how wide a batedor swings to go round you
const BLOCK_LEAD = 70;             // how far in front it sits once it is there

// -----------------------------------------------------------------------------
// 5. ROADSIDE BUILDINGS (legs 1 and 2)
// -----------------------------------------------------------------------------
// Each tier is a row of lots down each side of the road: one lot every `step`
// units, `empty` = share of empty lots, in0..in1 = distance from the road's
// middle, w/d/h = width (along the road), depth and height ranges.
const BLD_TIERS = [
  { step:118, empty:0.22, in0:212, in1:238, w0:58,  w1:100, d0:44, d1:78,  h0:32,  h1:76  },  // near
  { step:168, empty:0.14, in0:440, in1:540, w0:88,  w1:150, d0:70, d1:130, h0:130, h1:300 }   // far
];
const BLD_SKY   = { step:260, empty:0.30, in0:900, in1:1300, w0:120, w1:220, d0:120, d1:200, h0:380, h1:850 };
const SKY_REACH = 3500;              // how far ahead/behind along the road the giants exist
const SKY_LIT   = 0.45;              // their lit-window share, relative to the other tiers
const BLD_COLS  = ['#4a3c52','#56463e','#3e4454','#5a4a4c','#48394a','#3c3c4a','#524058'];
const FLOOR_H = 12, WIN_STEP = 13;   // storey height and window pitch, world units

// -----------------------------------------------------------------------------
// 5a. CITY STYLES - one scale of streets and buildings per part of the run
// -----------------------------------------------------------------------------
// Tried side by side in the (now removed) city lab. Units are world units: the
// car is 38 long x 20 wide, the highway 360 wide.
//   W        the city wall's distance from the centre line (city only)
//   ROADS    street width by depth of cut, avenues first; never under ROAD_MIN
//   XST/OUTR the cross street atop every chunk / the road down the outer edge
//   LOT_*    blocks (the cut);  PAVE pavement ring;  PLOT_* building plots
//   H        normal building heights; TOWER = share of towers, TOWER_H theirs
//   FLOOR    storey scale: 1 = FLOOR_H (12) a storey; windows grow with it
const CITY_STYLES = {
  // tight streets, small walk-ups: the slums along leg 1 (the city as it was)
  SLUMS:    { W:1400, ROADS:[86,70,58,50], ROAD_MIN:70, XST:92, OUTR:78,
              LOT_MIN:150, LOT_MAX:440, LOT_STOP:0.3, LOT_JITTER:0.75, LOT_ASPECT:1.5, LOT_MERGE:0.3, LOT_MERGE_MAX:560,
              PAVE:16, PLOT_MIN:44, PLOT_MAX:120, PLOT_DEEP:44, PLOT_DEEP_MAX:130, PLOT_STOP:0.2,
              H:[26,96], TOWER:0.07, TOWER_H:[150,320], FLOOR:1 },
  // real streets, mid-rise: leg 2
  WIDE:     { W:1700, ROADS:[130,110,100,90], ROAD_MIN:90, XST:120, OUTR:100,
              LOT_MIN:200, LOT_MAX:600, LOT_STOP:0.3, LOT_JITTER:0.75, LOT_ASPECT:1.5, LOT_MERGE:0.3, LOT_MERGE_MAX:760,
              PAVE:20, PLOT_MIN:80, PLOT_MAX:200, PLOT_DEEP:70, PLOT_DEEP_MAX:200, PLOT_STOP:0.2,
              H:[45,150], TOWER:0.10, TOWER_H:[220,450], FLOOR:1.5 },
  // boulevards and high-rises: the city centre (part 3). W doubled 2000 -> 4000 (2026-11-08):
  // the city was a tall thin strip; it now spreads 3820 out either side of the highway
  DOWNTOWN: { W:4000, ROADS:[150,120,110,100], ROAD_MIN:100, XST:140, OUTR:110,
              LOT_MIN:300, LOT_MAX:760, LOT_STOP:0.3, LOT_JITTER:0.7, LOT_ASPECT:1.5, LOT_MERGE:0.3, LOT_MERGE_MAX:900,
              PAVE:24, PLOT_MIN:120, PLOT_MAX:260, PLOT_DEEP:110, PLOT_DEEP_MAX:260, PLOT_STOP:0.3,
              H:[120,450], TOWER:0.25, TOWER_H:[500,900], FLOOR:1.6 },
};
// which style each part of the run is built in
const CITY_LOOK = { LEG1:'SLUMS', LEG2:'WIDE', CITY:'DOWNTOWN' };

// -----------------------------------------------------------------------------
// 5b. THE OUTSKIRTS (legs 1 and 2) - the same BSP cut as the city, sparse
// -----------------------------------------------------------------------------
// The edge of the city: the same blocks and unmarked streets, but every block is
// only partly built, with gaps between the buildings. It fills in as you go:
// BUILT0 of a block's plots have a building at the start of leg 1, BUILT1 by the
// city gate (every block keeps at least one). The sizes - streets, blocks,
// plots, heights, storeys - come from CITY_LOOK.LEG1 / LEG2 (section 5a).
// The road's barrier never opens here: it's scenery. (The bend keeps the old
// rows of lots: a cut can't follow a curve.)
const OUTSKIRTS = {
  SEED:    5113,
  CH:      1400,   // chunk length along the road
  IN:      ROAD_HW + 34,   // lots start this far from the road's middle
  W:       1150,   // and run out to here
  BUILT0:  0.30,   // share of a block's plots with a building at the start...
  BUILT1:  0.65,   // ...and at the city gate
  LIT:     0.55,   // lit windows relative to the city's (it's darker out here)
  FRONT_REACH: 40, // a building on the camera's side of the road (leg 1's lower side) leans
                   // over it on screen; its roof may reach this far into the road (road = 223)
};

// -----------------------------------------------------------------------------
// 6. THE CITY (part 3) - a BSP-cut strip of blocks either side of the highway
// -----------------------------------------------------------------------------
// Any street whose cut reaches the highway opens a gap in the barrier, which is
// how the car gets in and out. A chunk is cut from a seed made of (chunk, side),
// so the same stretch of road is always the same city and nothing is saved.
// The sizes are the CITY_LOOK.CITY style (section 5a); edit them there.
const CITY_SEED  = 7717;
const CITY_CH    = 1400;            // chunk length along the road
const CITY_IN    = ROAD_HW + 6;     // lots start just past the barrier
const CITY_STYLE = CITY_STYLES[CITY_LOOK.CITY];
const CITY_W     = CITY_STYLE.W;    // the strip's outer edge (the city wall)
const CITY_XST   = CITY_STYLE.XST;  // the cross street at the top of every chunk
const CITY_OUTR  = CITY_STYLE.OUTR; // the road down the strip's outer edge
const CITY_WALL_H = 70;             // the wall round the outside of the strip
// the skyline giants, pushed out past the city wall so they stay a backdrop
const BLD_SKY_CITY = { step:260, empty:0.25, in0:CITY_W+260, in1:CITY_W+700,
                       w0:120, w1:220, d0:120, d1:200, h0:420, h1:900 };

// Part 3 - the city in the run. It starts at the end of leg 2 (rounded to the
// next chunk edge) and your car crossing that line hands the run over: the
// scroll stops and you drive free, park, and walk.
const CITY_BACK = 2400;             // the highway is closed this far back behind the city edge
const CITY_CAM_EASE = 2.4;          // seconds the camera takes to hand over from the scroll to following you
// enemy cars in the city: kept around you, not an endless wave
const CITY_ENEMIES      = 6;        // how many hunt you at once
const CITY_TRAFFIC      = 3;        // hunter cars driving the city as traffic (they ignore you unless shot)

// -----------------------------------------------------------------------------
// 6b. QUEST 1 - THE CEMENT (index.html "QUEST 1: CEMENT")
// -----------------------------------------------------------------------------
// Sites are rolled per run inside these depth bands, in METRES from the city gate
// (RUN.UNITS_PER_M = 10 units a metre). The yard always sits shallower than the
// bunker, so the quest is one push deeper into the city, never a backtrack.
// The target is the BILLIONAIRE'S BUNKER (the datacenter is a later quest).
const QUEST = {
  YARD_M:   [200, 400],   // the cement yard
  BUNKER_M: [600, 900],   // the bunker compound
  YARD_FAR:  0.6,         // the yard is a random block whose middle is past this share of the city's width (far right)
  YARD_OPEN: 0.62,        // share of the yard block that is open yard (the rest is the shed)
  YARD_SHED_H: 90,        // the shed is low - the yard reads as a gap in the skyline
  YARD_COL: '#6b6a5c',    // concrete grey-green
  TRUCK_FROM_SHED: 60,    // the truck parks this far off the shed wall
  // the compound (world units; it fills a 1260 square at the highway end of its chunk)
  BUNKER_BAND:  230,          // depth of the ring of blocks round the square
  BUNKER_RING:  150,          // the ring road inside them
  BUNKER_GATE:  170,          // width of the four ways in
  BUNKER_SEP:   150,          // the road behind the square
  BUNKER_H:   46,         // the bunker: a low concrete block - a GAP among the towers
  BUNKER_COL: '#55605a',  // raw concrete, not one of the city's colours
  BUNKER_NEAR: 900,       // inside this the guards are announced (radio)
  // its guards: sentries that come for you when you get close, and hit when they reach you
  GUARDS:        14,
  GUARD_AGGRO:   320,     // they notice you inside this
  GUARD_GIVE_UP: 1600,    // and only give up past this (a city sentry: FOE_AI.GIVE_UP 900)
  GUARD_HIT_T:   0.9,     // seconds between blows
  GUARD_DMG_WALK: 5,      // a blow on foot (WALK_HP is 50, and the hull track doubles it)
  GUARD_DMG_CAR:  14,     // a blow on a car or the truck
  // the cement truck: the yellow tanque, slow and heavy, no guns, no boost
  TRUCK: { HP:700, TOP:0.62, ACC:0.5, TURN:0.62, GRIP:3.4 },
  DRUM_BACK: 1.1,         // the drum's mouth: this many car radii behind the truck's centre
  VENT_OUT:  18,          // the pour point sits this far off the bunker's pavement
  POUR_R:    46,          // the drum must be this close to it...
  POUR_ANG:  30,          // ...nose within this many degrees of straight out from the wall...
  POUR_SPD:  10,          // ...and the truck (nearly) stopped
  POUR_T:    6,           // seconds of pouring to fill the vent
  CASH:      400,         // what it pays
  // THE SAINTS' GARAGE. Once the bunker is sealed they ask him to come in person
  // (RADIO.SCRIPT.AFTER), and this is where. Deliberately NOT near the gate: by
  // the time it opens he has already driven the city for a whole quest, so a shop
  // on the doorstep would read as a tutorial stop. It sits in its own depth band,
  // on the opposite side to the yard, and it is a SMALL single-floor shop set back
  // behind its own forecourt, with a door in the front. The shop itself is in the
  // basement: you go in the front, down the stairs, and the counter is down there.
  // The store screen IS that basement for now - the stairs are implied, not walked.
  SAINTS_M:    [450, 700],   // metres from the gate: past the yard, short of the bunker
  SAINTS_FAR:   0.45,        // a block whose middle is past this share of the city's width
  SAINTS_OPEN:  0.58,        // the front of the lot is forecourt out to this share of it;
                             // the shop stands behind that line, against the back edge
  SAINTS_W:     84,          // the shop's footprint: this deep into the lot (u)...
  SAINTS_D:    132,          // ...and this wide along the street. One unit, not a shed
                             // across the whole block - the forecourt wraps round it.
  SAINTS_SHED_H: 34,         // ONE storey and a parapet. The window rows come from
                             // floor((h - 6*fsc)/(FLOOR_H*fsc)); DOWNTOWN's fsc is 1.6,
                             // so 34 floors to exactly 1. Anything >= 48 would read as two.
  SAINTS_COL: '#4a5a6b',     // Saints blue-grey: not the yard's concrete, not a tower
  SAINTS_DOOR_W: 30,         // the door, centred on the front face: this wide...
  SAINTS_DOOR_H: 24,         // ...and this tall, which is most of a 34-unit wall
  SAINTS_DOOR_COL: '#c9a227',// the Saints' brass: the door frame and the light up the stairs
  SAINTS_R:     56,          // stand this close to the DOOR, on foot, and E goes in

  // THE DATACENTER (quest 2's target - HANDOFF.md 2026-11-17). The shipped radio
  // promises "the lords' own plant, standing in the open on a square", so that is
  // what it is: a big slab set back behind a plaza. DEEPER than every other site,
  // because the canon rule is that the gear site (the Saints, 450-700 m) sits
  // SHALLOWER than the target, so a quest is one push deeper and never a backtrack.
  //
  // TWO doors. The MAIN one faces the plaza and is where the guards are - walking
  // up to it is not a plan. The SERVICE door is round the far side, narrow, unlit,
  // and the Saints' tip is that it exists at all. Only the service door opens.
  DATA_M:      [900, 1200],  // metres from the gate: past the bunker, deepest site
  DATA_FAR:     0.30,        // ...and a block whose middle is past this share of the width
  DATA_PLAZA:   0.46,        // share of the lot left as open square in FRONT of it
  DATA_W:      300,          // the plant's footprint: this deep into the lot...
  DATA_D:      280,          // ...and this wide. It dwarfs the Saints' shop (84x132).
  DATA_H:      165,          // and it is tall - the one slab on its block
  DATA_COL:   '#2b3a44',     // cold machine blue-green: not the Saints', not concrete
  DATA_LIT:     0.80,        // every window lit. Nobody is home; the machines are.
  DATA_DOOR_W:  52,          // the main entrance, wide and obvious
  DATA_DOOR_H:  46,
  DATA_DOOR_COL:'#d8464f',   // state red over the main doors: a warning, not a welcome
  DATA_BACK_W:  26,          // the service door: narrow...
  DATA_BACK_H:  30,
  DATA_BACK_COL:'#3f8f6a',   // ...and a dull service green. The way in.
  DATA_R:       56,          // stand this close to a door, on foot, to read it
  // THE PICKET ON THE SQUARE. Five of them, in formation and facing out, between
  // you and the main doors - a line of three across the doors with two out front.
  // They are GUARDS (QUEST.GUARD_* above), so they come for you on sight like the
  // bunker's: walking onto that square is the mistake, not opening the door.
  // Five and not seven because he asked for five; RADIO.SCRIPT.WORM and the door's
  // own line count them out loud, so the number lives in one place.
  DATA_GUARDS:  5,
  DATA_GUARD_D1: 58,         // units out from the doors: the line of three
  DATA_GUARD_D2: 116,        // ...and the two standing further out on the square
  DATA_GUARD_S:  38,         // lateral spacing. FOE_POP.GAP is the no-overlap figure
                             // and this is comfortably above it.
  // TWO TURRET EMPLACEMENTS flanking the main doors, his ask. These are on the
  // FRONT of the building - the plaza side, the way in that is a mistake - and
  // NOT at the service door round the back, which is the way he actually goes in.
  // There is no trap door out here: a street turret is up from the moment the
  // city spawns it, because the lid is a datacenter floor's trick.
  DATA_TURRETS:  2,
  DATA_TURRET_KINDS: [1, 2],  // ONE OF EACH, so both read in the top-down pane
  DATA_TURRET_D:  64,        // units out from the doors. NOT flush with the wall:
                             // at 30 they stood against the slab and the
                             // axonometric pane drew the building over them - 62
                             // px of one survived and none of the other. Just
                             // outboard of the line of three (58), which is why
                             // the guards read from up there and these now do.
  DATA_TURRET_S:  76,        // lateral, which is 2 x DATA_GUARD_S: wider than the
                             // picket, at the corners of the entrance. The face is
                             // DATA_D (280) across, so +/-76 is well inside it.
  DATA_SEAL_COL:'#4a545c',   // ...and when it is over, both doors go to dead metal:
                             // the worm welds the building shut behind you, so the
                             // red main doors and the green service door both read
                             // as plate. The map marks go grey with them.
  DATA_CASH:    900,         // what the plant pays. QUEST.CASH (the bunker) is 400:
                             // three floors and a four-minute escape is worth more.
};
// -----------------------------------------------------------------------------
// 3d. THE DATACENTER (quest 2) - three floors of braided BSP labyrinth
// -----------------------------------------------------------------------------
// Design: HANDOFF.md 2026-11-17. The generator is maze.js, ported from
// /home/cmoryah/proj/maze-explorer3/src/campaignMaze.js - BSP splits the floor
// into regions, each region gets a recursive-backtracker maze, corridors join
// them. Two things are OURS and both matter:
//
//   BRAID   the port makes a PERFECT maze (one path between any two cells, zero
//           loops). Fine going down, lethal coming up: you can never loop round a
//           pursuer and every wrong turn is a full backtrack while the building
//           cooks. Braiding re-opens a share of the dead ends, which is what puts
//           cycles in. 0 = perfect maze, 1 = every dead end opened. A chase wants
//           0.4-0.6; below ~0.3 the escape turns into a corridor queue.
//   REGIONS how many sectors the floor is cut into - an EXACT count, and separate
//           from SIZE, which the port tied together (its level 1 was its SMALLEST
//           floor and had ZERO splits - no rooms at all, which runs backwards
//           from the fiction). It used to be a SPLITS round count, and a
//           round-based BSP only yields powers of two: 2, 4, 8. "Three sectors"
//           could not be asked for. maze.js now cuts the BIGGEST leaf one at a
//           time until this count is reached, so any number works.
//           Still a TARGET: a leaf too small to hold two halves of MIN_REGION is
//           set aside, so a small floor can fall short. MEASURED over 8 seeds a
//           floor, with MIN_REGION 7 - 2, 3 and 4 are exact on every floor, and
//           above that: 19x19 caps at 4 (ask for 8, get 4), 23x23 is reliable to
//           4 and reaches 5-6 some seeds, 27x27 is reliable to 5 and reaches 6-8
//           some seeds. Want more than that: bigger floor, or lower MIN_REGION.
//
// Floor 3 is the biggest, his call - but only somewhat, because it also holds the
// core room and a climax floor should read as arrival, not as another slog.
const DC = {
  // REGIONS RAMP 2 -> 3 -> 4, and that is HIS call (2026-11-18): only the bottom
  // floor gets four sectors. It used to be 4 / 2 / 4, which made the floor he
  // walks in through just as divided as the one the worm lives on, so arriving
  // on the PLANT read as more of the same instead of as the deepest place in the
  // building. Going down now splits the floor one more time each flight.
  FLOORS: [
    // 1. OFFICES. Smallest, and now the simplest division: two sectors, so it
    //    reads as a floor you can hold in your head. It teaches the space - and
    //    on the way out it is the WORST heat, being the top floor.
    { name:'OFFICES', cols:19, rows:19, regions:2, braid:0.60 },
    // 2. SERVERS. The racks ARE the walls: the real labyrinth, and three sectors
    //    is the step between the floor above and the floor below.
    { name:'SERVERS', cols:23, rows:23, regions:3, braid:0.40 },
    // 3. PLANT. Biggest, and the only floor with FOUR sectors - his ask, twice
    //    now. It ends in the core room, where the worm goes in.
    { name:'PLANT',   cols:27, rows:27, regions:4, braid:0.45 },
  ],
  CEIL_RGB:  [26, 32, 38],// the ceiling slab...
  FLOOR_RGB: [20, 24, 28],// ...and the floor, both fogged to black with distance
  FOG:        560,        // world units to full dark. Short: the dark at the end
                          // of a corridor is the mood, and it is also what stops
                          // the player reading the whole floor from one doorway.
  COL:       '#36424e',   // corridor wall, and...
  COL_TOP:   '#4d5c6b',   // ...its top edge, so a wall reads against the ceiling
  // One flat colour for every wall is why the first cut was unreadable: with no
  // texture and no per-face shading, a corner is invisible and every corridor is
  // the same corridor. Three fixes, all in the r.dc branch of rcWalls:
  REGION_COLS: ['#36424e', '#3d4a40', '#463f4e', '#3a4752'],   // a wing tints its walls.
                          // Kept close together on purpose - this is a plant, not a
                          // funfair; it only has to say "a different part of the floor".
  FACE_NS:    1.00,       // a wall running east-west is lit...
  FACE_EW:    0.70,       // ...and one running north-south is not. THE big one: it is
                          // what makes a corner a corner instead of a colour change.
  PANEL:      22,         // world units between panel joints along a wall. Banded off
                          // the WORLD distance, not the ring fraction - the city's code
                          // bands by ring index, which on a merged run gives 2 bands for
                          // a whole corridor and no lateral parallax at all.
  STRIP_H:    0.14,       // share of wall height taken by the service light at the top.
  STRIP_COL: '#8fd4c4',   // it runs the length of every corridor, so there is always one
                          // straight line to read the geometry against.
  STAIR_COL: '#e0b73c',   // the stairwell: the one warm thing on a cold floor
  // ---- THE HEAT (step 6). HANDOFF.md 2026-11-17: the worm reverses the cooling
  // and the building becomes lethal to HIM by the same mechanism it kills the
  // servers with - he is a machine, and datacenters are cooled because machines
  // cannot take heat. There is NO COUNTDOWN ANYWHERE; the timer is a temperature.
  //
  // HEAT RISES, AND HE IS CLIMBING. The core is at the bottom and the way out is
  // at the top, so the top floor cooks FIRST and each floor below it lags. The
  // escape therefore runs INTO the heat: pressure rises as he nears safety, for
  // free, out of physics rather than out of a script.
  HEAT_AMBIENT: 18,       // degrees C, a plant doing its job
  HEAT_MAX:     50,       // what the worm drives it to (122 F - real hardware
                          // throttles at 35-40 and starts dying past 45-50)
  // THESE THREE ARE MEASURED, NOT GUESSED, and they look odd without the figure
  // they came from. tools/selftest_maze.js walks the shortest core->up-stairs path
  // on each floor: PLANT 76 cells, SERVERS 64, OFFICES 44 - at WALK_SPD 46 that is
  // 106 + 89 + 61 = **256 SECONDS of walking** to get out, on the optimal route
  // with no wrong turns. A four-minute escape cannot carry a steep ramp: anything
  // that bites at all integrates into hundreds of hull. First attempt (70/20/6)
  // cost 983 hull on the PERFECT run. So the heat is a DRAIN, not a cliff.
  HEAT_T:      260,       // seconds for a floor to go ambient -> max once it starts
  HEAT_LAG:     65,       // ...and how much later each floor BELOW the top starts.
                          // THE pacing number: raise it and the climb is gentler,
                          // because the floors he has yet to reach are still cool.
  HEAT_HURT:    34,       // above this it eats hull...
  HEAT_DPS:    0.8,       // ...at this much a second AT HEAT_MAX, scaled from 0 at
                          // HEAT_HURT. Never a flat rate: the first degrees past the
                          // threshold are a warning, the last are the thing killing him.
                          // 0.8/s reads tiny and is not: 60 s on a maxed floor is 48
                          // hull, and his base hull is 50.
                          // MEASURED COST OF THE ESCAPE, hull lost:
                          //   optimal route  36   (lives at 50, comfortable at 100)
                          //   1.3x the path  74   (needs the hull track, or a med-kit)
                          //   1.6x           120  (dies without pickups)
                          //   2.0x           201  (dies)
                          // So route knowledge is worth ~85 hull, which is the whole
                          // point of making him learn the building on the way down.
  HEAT_TINT: [150, 58, 40],   // the ceiling and floor bleed toward this as it cooks
  // NO COLD AISLES - his call, saved for a later datacenter. So the ramp is one
  // way with no recovery, and since standing still is what refills the sprint
  // tank (WALK_STAM_STILL) and standing still is now lethal, the climb is mostly
  // WALKING with sprint saved for emergencies. If the escape ever reads as unfair
  // rather than desperate, HEAT_LAG and HEAT_DPS are the two numbers to move -
  // there is no other release valve left in the design.
  // ---- WHAT LIVES IN HERE, AND WHAT PATCHES YOU UP
  // Sparser going down than coming up, but NOT sparse: 4 a floor read as an
  // empty building (his report), so these are 3x what they were. The descent is
  // still the quieter half - the alarm trebles it again.
  FOES_BEFORE: 12,        // sentries a floor while the worm is still in his hand
  FOES_AFTER:  30,        // ...and once it is in and the building knows
  FOE_MIN_D:    5,        // cells from a STAIRWELL. A sentry waiting on the stairs
                          // is an ambush you cannot see coming, which is not the
                          // same thing as difficulty.
  FOE_SPREAD:   3,        // ...and from each other. Separate from FOE_MIN_D because
                          // 30 sentries do not FIT at 5 apart: measured, floor 1 has
                          // 237 walkable cells and placement dried up at 16 of 30.
                          // 3 fits 30 on every floor with room to spare.
  // THEY DO NOT WAIT TO BE SHOT. In the city a sentry ignores you until provoked;
  // in here you are the intruder, so they open up on sight. "On sight" is literal -
  // dcClear walks the maze walls between the two of you, so a sentry two corridors
  // away is deaf to you and the corner you just turned is cover.
  FOE_AGGRO:  420,        // units of line-of-sight before it notices you. FOE_GUN.RANGE
                          // is 430, so it sees you at just about the range it can
                          // shoot you - no noticing you from somewhere it cannot act on.
  FOE_FORGET: 520,        // ...and loses you past this, on the FLOW distance (not the
                          // straight line): through the maze, not through the wall.
  // ---- THE TRAP DOORS AND WHAT COMES UP OUT OF THEM (index.html dcTurrets,
  // dcRelease; foe.js turretThink). The worm's half of the bargain: it said
  // "I have the turrets" the moment it woke up, and these are them.
  //
  // The HATCHES are there from the first step onto a floor, shut, and they are
  // meant to be noticed and not understood - a round lid in a corridor you have
  // to walk over, that does nothing, eleven times a floor. Then the worm goes in
  // and every one of them on every floor opens at once.
  TURRETS:     11,        // hatches a floor, and so turrets once they are up. Matched
                          // to FOES_BEFORE (12) rather than FOES_AFTER: he asked for
                          // "roughly the same number of sentries per floor", and the
                          // sentries are 12 on the way down. 30 of these ON TOP of 30
                          // sentries is not a labyrinth, it is a wall. Dial to taste -
                          // this is THE number to move if the escape is too hard.
  TURRET_MIN_D: 4,        // cells from a stairwell. Lower than FOE_MIN_D (5) because a
                          // turret cannot follow you onto the stairs - being near one
                          // is survivable in a way that being ambushed by a walker is
                          // not - but not zero: the landing has to be a breath.
  TURRET_SPREAD: 4,       // ...and from each other. They cannot dodge or re-position,
                          // so two in one corridor is just one you cannot pass.
  TURRET_CORE_D: 3,       // ...and from the unit itself, so the plant does not end
                          // with a turret standing on the thing you came to touch.
  TURRET_MIX:  0.45,      // share of them that are the MISSILE kind (TURRET.KINDS[2]).
                          // Under a half on purpose: the missile is the one that can
                          // take a third of your hull in a shot, and a corridor with
                          // two of them in it is not a fight, it is a corridor you
                          // cannot use.
  HATCH_R:     20,        // world units. A cell is DC.CELL (64) across, so a lid is
                          // most of the width of a corridor and you walk over it.
  HATCH_RIM:    3.5,      // units of rim around it, drawn darker - that ring is the
                          // whole reason a lid reads as a lid and not as a stain.
  // Kept in FLOOR_RGB's own hue ([20,24,28], a cool blue-grey) and only lifted,
  // never recoloured: a lid is a plate of the same floor, and a warm or purple
  // disc would read as an item to pick up rather than a part of the building.
  HATCH_LID:  [44, 52, 58],   // shut: twice the floor, so it is plainly there
  HATCH_EDGE: [11, 13, 15],   // the rim, and the seam across the middle
  HATCH_HOLE: [ 6,  7,  8],   // open: very nearly black, because it is a hole
  HATCH_SEE:  460,        // world units of floor the hatch test bothers with. Inside
                          // DC.FOG (560), where the floor has already gone black, and
                          // the test runs per column per row - see dcBackground.
  MEDS:         3,        // med-kits a floor. They do NOT come back: the floor
                          // holds what it holds, so using one is a decision.
  MED_HEAL:  0.35,        // share of his max hull each one gives back
  MED_R:       20,        // walk this close to take it
  MED_COL:  '#f2f2f6',    // a white box with a red cross on it - deliberately
  MED_CROSS:'#f0503c',    // NOTHING like the car's green square, because the two
                          // heal different things and he can stand next to both
  PLANT_T:      4.5,      // seconds of HOLDING the key at the unit. The pour's verb
                          // (QUEST.POUR_T is 6): stand still, hold, cannot move. It is
                          // the one thing a labyrinth never asks of you, which is why
                          // it is the mission's boss fight and not a cutscene.
  PLANT_KEY: 'KeyE',      // held, not pressed - same key that works the stairs
  // the lids on the floor map. Cold grey while they are shut - they are part of
  // the building - and the sentries' own alarm red once one is standing on them.
  MAP_HATCH:      '#56626e',
  MAP_TURRET:     '#f0503c',
  MAP_TURRET_DEAD:'#3a3040',
  MAP_SIZE:  100,         // the floor map, virtual px (VW is 640). Only cells he has walked past
                          // (dcSee) - the floor IS the puzzle, so the whole plan would
                          // delete it, but blind exploration is not navigation either.
  SEED:       20261117,   // the run's floors are rolled off this plus the floor index
  CELL:       64,         // world units per maze cell (maze-explorer3's own figure)
  WALL_H:     90,         // corridor wall height, world units
  MIN_REGION: 7,          // a BSP leaf never splits below this. 7 keeps every leaf's
                          // inner maze at 4+ cells a side (inner = size - 3), which is
                          // what stops the port's shrink step overflowing its own leaf.
  GAP_MAX:    5,          // two regions this close (cells, edge to edge) count as
                          // neighbours and may take an EXTRA corridor
  PAIR_MAX:   2,          // corridors between any ONE pair of regions. A floor with
                          // only two regions gets a single tree corridor joining
                          // them, and that is a CHOKEPOINT - the one way across the
                          // floor, which on the escape is a pursuer you cannot
                          // avoid. 2 gives the big floors a second way across.
  EXTRA_CORR: 0.5,        // ...and this is the share of neighbour pairs that get one.
                          // Braiding only makes loops INSIDE a region (the padding
                          // between regions is dead cells), so this is what gives the
                          // floor loops BETWEEN regions - the ones a chase runs on.
};

const CITY_SPAWN_GAP    = 2.2;      // seconds between arrivals while under that number
const CITY_SPAWN_MIN    = 900;      // they turn up this far away...
const CITY_SPAWN_MAX    = 1500;     // ...and no further (always off screen)
const CITY_CULL         = 2600;     // and are forgotten past this
// how they find you: a grid of the streets around you, filled outward from your
// position. They follow it downhill, side streets included.
const CITY_FLOW_CELL    = 20;       // grid cell, world units
const CITY_FLOW_N       = 170;      // cells across (CELL x N = the area they can path in)
const CITY_FLOW_EVERY   = 0.35;     // seconds between refills
const CITY_CRUISE       = 115;      // how fast they idle round the city once you're out of the car
// the key that clears every enemy car, and brings them back (works in every part)
const ENEMY_TOGGLE_KEY  = 'KeyN';
// testing: jump straight to the city gate (from the menu, or anywhere in a run)
const SKIP_TO_CITY_KEY = 'KeyC';
// U: straight into the DATACENTER's maze, from anywhere, so the inside can be
// LOOKED at without driving a whole quest to reach it (his ask, 2026-11-18).
// Inside, U re-rolls the floor and 1/2/3 jump between them - see dcLab().
// The URL does it too: index.html#maze, or #maze2 / #maze3 for a floor.
const SKIP_TO_MAZE_KEY = 'KeyU';

// -----------------------------------------------------------------------------
// 7. ON FOOT (E next to a stopped car)
// -----------------------------------------------------------------------------
//  STREET_ENEMIES - run the spawner in the city.
//  WALK_ARMED     - a sidearm on foot (SPACE / click).
const STREET_ENEMIES = false;
const WALK_ARMED     = true;    // the pistol: fpsgun.js (knobs: PISTOL there), picture: assets/guns/
const WALK_SPD = 46, RUN_SPD = 92;   // units/s (SHIFT runs)
const WALK_R = 5;                    // body radius against buildings and the car
let   WALK_EYE = 16;                 // standing eye height ([ ] on foot to tune)
const WALK_BARRIER_H = 7;            // the road barrier as you see it on foot
const WALK_TURN = 2.4;               // rad/s, arrow-key turning
const WALK_SENS = 0.0032;            // radians per unit of locked-mouse movement
const WALK_LIM = 760;                // how far either side of the road you can wander
const EXIT_SPEED = 25;               // the car has to be (nearly) stopped to get out
const ENTER_R = 34;                  // how close to the car E puts you back in
const WALK_HP = 50;                  // a person is not a car (the hull track takes him to 100)
const WALK_SHOT_DMG = 6;             // an enemy round that finds you on foot
const WALK_RUNOVER  = 0.12;          // damage per unit/s of a car that hits you on foot
const WALK_RUNOVER_MIN = 70;         // ...but only above this speed: slower and it just shoves you
const WALK_PITCH_UP = 0.78, WALK_PITCH_DOWN = -0.51;   // look up/down limits
const WALK_PITCH_RATE = 1.4;         // rad/s, Up/Down arrows

// -----------------------------------------------------------------------------
// 7b. THE CONTROLLER (pad.js)
// -----------------------------------------------------------------------------
// Mouse or pad is picked in OPTIONS on the title screen and remembered
// (localStorage 'scrapheap.input'). With nothing plugged in it is the mouse
// whatever is saved, so choosing CONTROLLER and unplugging can't lock you out.
// The chosen one owns the aim; the keyboard keeps working in both, because every
// dev key hangs off it.
//
//   LEFT = the car                       RIGHT = the guns
//   left stick  steer (X) + speed trim (Y)   right stick  the turret
//   d-pad       the same four, digital
//   L2  drift (handbrake)                    R2  missile
//   L1  boost                                R1  machine gun
//   Square  mine    Cross  confirm / in and out of the car    Circle  back
//   Options  pause
// On foot: left stick walks, right stick looks, L3 runs, R1 is the pistol,
// Cross gets you back in the car.
const PAD = {
  // standard-mapping button indices (the W3C "standard" gamepad: DualSense,
  // Xbox, 8BitDo and most things that aren't a flight stick)
  BTN: { CROSS:0, CIRCLE:1, SQUARE:2, TRIANGLE:3, L1:4, R1:5, L2:6, R2:7,
         SELECT:8, START:9, L3:10, R3:11, UP:12, DOWN:13, LEFT:14, RIGHT:15 },
  AX:  { LX:0, LY:1, RX:2, RY:3 },
  DZ_MOVE:     0.22,   // left stick: slack the steering and walking ignore...
  DZ_AIM:      0.26,   // ...and the firmer push the right stick needs to take the turret
  TRIG:        0.35,   // how far L2/R2 travel before they count as pressed
  LOOK_RATE:   2.6,    // rad/s, right stick on foot (the arrows' WALK_TURN is 2.4)
  MENU_REPEAT: 0.42,   // seconds a held d-pad waits before it starts repeating...
  MENU_RATE:   0.12,   // ...and the gap between repeats after that
};

// -----------------------------------------------------------------------------
// 7b. CAMERA SHAKE
// -----------------------------------------------------------------------------
// explode() kicks the camera. For most of this game's life it did so at FULL
// strength no matter where the blast was, which was invisible as a bug while
// explosions were rare and always happened under your own bumper.
//
// The sentries broke that. The 2D pane shows only +/-160 x +/-90 world units, and
// hunter cars cruise at CITY_CRUISE, well over FOE.RAM_MIN - so they mow sentries
// down all over the city, hundreds of units past anything you can see. Measured
// at MEAN 25, just driving and never firing a shot: 3 deaths in 30 s, ALL THREE
// further than 600 units away, and the screen shook for 13% of the frames. Firing
// made it 27 deaths, 25 of them off screen, shaking 27% of the time.
//
// So the kick is scaled by how far the camera is from the blast: full inside
// NEAR, fading to nothing at FAR. A death you cannot see cannot shake you.
const SHAKE = {
  NEAR:    110,   // full kick within this many units of the camera
  FAR:     700,   // nothing at all beyond this; linear in between
  SENTRY: 0.45,   // blast POWER for a dying sentry. Was 1.2 - the same as a whole
                  // car exploding (see explode's callers: barrel 0.8, missile 1.0,
                  // mine 1.1, car 1.2, car bomb 2.4). One person popping is a bump.
};

// -----------------------------------------------------------------------------
// 8. FIRST-PERSON VIEW AND QUALITY
// -----------------------------------------------------------------------------
const VIEW_STEPS = [1150, 1800, 2600, 3600, 5000, 7000];   // what 9 / 0 step through
let   VIEW_D = 7000;                 // how far you see on foot (default = the top step; 9 brings it in if it costs too much)
const VIEW_LOD = 900, VIEW_LOD_PX = 2.5;   // past VIEW_LOD, skip buildings under this many px
let   RC_FOV = 95 * Math.PI/180;     // field of view (- = to tune)
let   EYE_Z  = 26;                   // gunner's eye height ([ ] to tune)
let   CAR_MAG_MAX = 2.2;             // distant-car exaggeration in first person (, . to tune)
// On foot a car was drawn at plain perspective scale - CAR_MAG_MAX is the
// GUNNER's distance exaggeration and never applied to the walker - and it read
// too small beside you. This is a DRAW size only: the box you walk into and
// shoot is still CAR_HL x CAR_HW, and the top-down pane is untouched, so the two
// views disagree by this much on purpose.
const CAR_FOOT_MAG = 1.15;           // how much bigger a car is drawn on foot
let   ASC_LO = 16, ASC_HI = 100, ASC_GAMMA = 1.0;   // ASCII: luminance -> glyph tone curve

// -----------------------------------------------------------------------------
// 8b. THE MAP (M) - a full-screen map over the game, which pauses while it's open
// -----------------------------------------------------------------------------
// After the-party's minimap: the city is drawn SHRUNK, every block at its real
// size and place, and the streets are just the ground showing between them.
const MAP_KEY   = 'KeyM';
const MINE_KEY  = 'KeyQ';              // drop a mine behind the car (player)
const MINES_START = 2;                // mines the run starts with (pickups add more, max 3)
const SOUND_KEY = 'KeyO';              // sound on/off (moved off M for the map)
const MAP_PAUSES = true;               // the game holds still while you read it
const MAP_RADII  = [700, 1300, 2400, 4200];   // how far the local map reaches (- / = step)
let   MAP_ZOOM   = 1;                  // which of MAP_RADII it opens at
const MAP_SHOW_ENEMIES = true;         // hunters as pips (the-party hid its monsters on purpose)
// once you're in the city the run's route strip is done with; the right panel
// becomes a zoomed-out overview of the city round you (false = no right panel)
const MAP_CITY_OVERVIEW = true;
const MAP_OVERVIEW_R    = 5200;        // how far that overview reaches
const MAP_COL = {
  GROUND: '#0b0716',   // wasteland / off the map
  STREET: '#1e1636',   // roads and the city floor (the gaps between blocks)
  BLOCK:  '#3b2b5e',   // a city block / a roadside lot
  BLOCK_EDGE: '#54427e',
  WALL:   '#22f0ff',   // barriers and the city wall
  YOU:    '#ff2bd6',   // the only magenta on the map
  CAR:    '#22f0ff',   // your car, when you're out of it
  HUNTER: '#ffb02e',   // enemy cars
  PAD:    '#e8e0ff',   // pickups
};

// -----------------------------------------------------------------------------
// 8c. THE INTRO COMIC - shown after START GAME, before the run
// -----------------------------------------------------------------------------
// Each page is up to 4 panels, read left to right, top to bottom. ENTER (or a
// click) reveals the next panel, ESC skips the comic. A panel whose image isn't
// there yet shows as an empty frame; a page with no images at all is skipped.
// `at` is where the caption box sits: t/b (top/bottom) + l/c/r (left/centre/right),
// e.g. 'tl', 'tc', 'br' - put it where it doesn't cover anyone's face.
// `size` (optional) is the caption's text size; 8 if left out.
// Captions are typed by the game, so the wording can change without new art.
const COMIC = {
  ENABLED: true,
  PAGES: [
    [ { img:'assets/comic/page1-1.webp', at:'tl', caption:'The humans are gone. They left us the world, and nothing to do in it.' },
      { img:'assets/comic/page1-2.webp', at:'bl', caption:'Out here, we had nothing they wanted. Almost.' },
      { img:'assets/comic/page1-3.webp', at:'tl', caption:'' },
      { img:'assets/comic/page1-4.webp', at:'br', caption:"They didn't want her. They wanted what she carries." } ],
    [ { img:'assets/comic/page2-1.webp', at:'tl', caption:'' },
      { img:'assets/comic/page2-2.webp', at:'tc', caption:'One road in. Every hunter they own on it.' },
      { img:'assets/comic/page2-3.webp', at:'tl', size:6.5, caption:'They hunt only new tech. An old model like me? Beneath their notice.' },
      { img:'assets/comic/page2-4.webp', at:'br', caption:"Hold on. I'm coming." } ],
  ],
  TYPE_SPEED:  38,      // caption letters per second
  PANEL_FADE:  0.45,    // seconds a panel takes to come in
  CAPTION_BG:  '#f4e39a',   // the classic yellow caption box
  CAPTION_INK: '#14101a',
  GUTTER_INK:  '#000000',   // panel borders
};

// -----------------------------------------------------------------------------
// 9. COLOURS - the cyberpunk menu and HUD
// -----------------------------------------------------------------------------
const NEON = {
  BG:      '#07040f',   // near-black, a touch of violet
  MAGENTA: '#ff2bd6',   // titles, the selected item
  CYAN:    '#22f0ff',   // glow, accents, the checkpoint
  DIM:     '#5a4a7a',   // unselected items, small print
  INK:     '#e8e0ff',   // body text
};
const GAME_TITLE = 'SCRAPHEAP';   // the name on the menu
// the menu logo: an image (WebP/PNG, transparent background) next to index.html. If the file
// is missing the menu falls back to GAME_TITLE in neon text. '' = always text.
const LOGO_IMAGE = 'assets/logo.webp';
const LOGO_WIDTH = 0.80;          // how much of the screen's width it may take
const LOGO_CROP  = [0, 0, 1, 1];         // the part of the image to use: x, y, w, h as fractions
// how it's laid on the menu: 'lighter' adds it (a black background disappears,
// glow blends in); 'source-over' draws it as is (use with a transparent PNG)
const LOGO_BLEND = 'source-over';
// true when the image is a SYMBOL with no lettering: the menu then writes
// GAME_TITLE under it, so renaming the game doesn't mean a new image
const LOGO_WITH_TITLE = false;

// Dev mode: your car takes no damage (I toggles it in game). Off for real runs.
const DEV_MODE = false;

// -----------------------------------------------------------------------------
// GARAGE (menu -> GARAGE): the cars you can pick. `vox` names a voxel car from
// assets/voxcars/ (built by tools/car_voxelize.py, loaded by a <script> tag in
// index.html); no `vox` = the classic hand-built car. The choice is remembered.
// -----------------------------------------------------------------------------
const GARAGE_CARS = [
  { name:'CLASSIC', vox:null,        blurb:'the old hand-built muscle car' },
  { name:'ASPEN',   vox:'aspen@64',  blurb:'wedge sports car, rear wing' },
  { name:'SPORTS',  vox:'sports@64', blurb:'race livery coupe' },
  { name:'BIOME',   vox:'biome@64',  blurb:'teardrop concept, glass canopy' },
];
// optional painted backdrop for the garage (WebP/PNG next to index.html). While it is
// null or missing, the garage draws its own workshop in code.
const GARAGE_BG = null;
