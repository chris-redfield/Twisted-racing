#!/usr/bin/env node
// Checks the 2D FOE PATH - a foe that is artwork rather than a model
// (tools/sprite_sheet_2d.py -> FOE_SPRITES -> foe.js foeSpriteSheet).
//
//   node tools/selftest_bear.js
//
// THE PINK BEAR IS OUT OF THE GAME (CITY_BEARS.ON is false since 2026-12-24)
// and index.html no longer loads his art, so this file loads
// assets/enemies/bear-2d.js itself and spawns a sprite foe by hand. That is
// deliberate: the machinery was kept for the next 2D model, and machinery with
// no test rots. The city-spawn section follows CITY_BEARS.ON, so turning him
// back on tests the spawner too without touching this file.
//
// The canvas is a no-op here, so like selftest_foe.js this proves the WIRING:
// that the sheet is packed and reachable, that the yaw mapping lands the
// artist's front cell where the game's frame maths expects it, and that a
// sprite foe draws from every angle and through the hit flash without
// throwing. Whether he LOOKS right is a screenshot question.
//
// ONE THING THIS FILE DEPENDS ON: tools/headless.js resolves data: URLs into
// its Image stub. Before that, every Image stayed unloaded, foeSpriteSheet()
// returned null forever, and a test like this one would have passed while
// exercising nothing at all.
'use strict';
const fs = require('fs');
const path = require('path');
const { load } = require('./headless.js');
// every FAILURE also goes to selftest-failures.log - see tools/selftest_log.js
const flog = require('./selftest_log.js').open('selftest_bear');

const ROOT = path.join(__dirname, '..');
const g = load(path.join(ROOT, 'index.html'));
const E = g.E;
const frame = (n = 1) => { for (let i = 0; i < n; i++) g.tick(); };
let fails = 0, total = 0;
function ok(name, cond, extra = '') {
  total++;
  if (cond) console.log(`  ok   ${name}`);
  else { fails++; flog.fail(name, extra);
         console.log(`  FAIL ${name}${extra ? '  <- ' + extra : ''}`); }
}
const head = (s) => console.log(`\n-- ${s}`);

frame();

head('the bear is OUT of the running game');
ok('CITY_BEARS is off', E('CITY_BEARS.ON') === false);
ok('index.html does not load his art',
   !/<script src="assets\/enemies\/bear-2d\.js">/.test(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
ok('so nothing registered a sprite', E('typeof FOE_SPRITES === "undefined" || !FOE_SPRITES.bear') === true);
E('stage = "run"'); E('startMatch(1)'); frame(1); E('skipToCity()'); frame(30);
ok('and no bear walks the city', E('foes.filter(f => f.sprite).length') === 0);
ok('while the four GATE samurai still do - removing him disturbed nothing',
   // by key, not by f.melee: since FOE_KINDS the general population carries
   // samurai as well, so "every melee foe" is no longer the gate crowd
   E('foes.filter(f => f.key && String(f.key).indexOf("samurai:") === 0).length') === E('CITY_SAMURAI.COUNT'),
   E('foes.filter(f => f.key && String(f.key).indexOf("samurai:") === 0).length') + ' at the gate, '
   + E('foes.filter(f => f.melee).length') + ' melee in all');

head('the packed art is still good (loaded here, not by the game)');
E(fs.readFileSync(path.join(ROOT, 'assets', 'enemies', 'bear-2d.js'), 'utf8'));
ok('bear-2d.js registers into FOE_SPRITES', E('!!FOE_SPRITES.bear') === true);
ok('as a data URL - file:// cannot read pixels back, and the ASCII pass does',
   E('FOE_SPRITES.bear.src.slice(0,15)') === 'data:image/png;');
ok('16 yaws, matching FOE_RIG.YAWS', E('FOE_SPRITES.bear.n') === E('FOE_RIG.YAWS'),
   E('FOE_SPRITES.bear.n') + ' vs ' + E('FOE_RIG.YAWS'));
ok('baked at the same pixel density as the voxel foes',
   E('FOE_SPRITES.bear.vsc') === E('FOE_VSC'),
   'vsc ' + E('FOE_SPRITES.bear.vsc') + ' vs FOE_VSC ' + E('FOE_VSC'));
ok('his feet sit at the bottom of the frame (ay is the ground line)',
   E('FOE_SPRITES.bear.ay') > E('FOE_SPRITES.bear.fh')*0.9 &&
   E('FOE_SPRITES.bear.ay') <= E('FOE_SPRITES.bear.fh'),
   'ay ' + E('FOE_SPRITES.bear.ay') + ' of fh ' + E('FOE_SPRITES.bear.fh'));
ok('and he stands FOE.H tall once the padding is taken off',
   Math.abs((E('FOE_SPRITES.bear.fh') - 2*(E('FOE_SPRITES.bear.fh') - E('FOE_SPRITES.bear.ay')))
            / E('FOE_SPRITES.bear.vsc') - E('FOE.H')) < 0.6,
   ((E('FOE_SPRITES.bear.fh') - 2*(E('FOE_SPRITES.bear.fh') - E('FOE_SPRITES.bear.ay')))
    / E('FOE_SPRITES.bear.vsc')) + ' vs FOE.H ' + E('FOE.H'));

head('the sheet resolves into the voxel sheet CONTRACT');
E('foeSpriteSheet("bear")'); frame();            // first call starts the load
ok('a sheet comes back', E('!!foeSpriteSheet("bear")') === true);
ok('it is flagged 2D', E('foeSpriteSheet("bear").sprite') === true);
ok('nothing is left to bake', E('foeSpriteSheet("bear").left') === 0);
ok('...and the ledger is full, so foeCellEnsure is a no-op on it',
   E('Array.from(foeSpriteSheet("bear").cell).every(b => b === 1)') === true);
ok('one pose: a turnaround has no walk frames', E('foeSpriteSheet("bear").poses') === 1);
ok('the image decoded to the packed sheet size',
   E('foeSpriteSheet("bear").cv.width') === E('foeSpriteSheet("bear").fw * foeSpriteSheet("bear").n') &&
   E('foeSpriteSheet("bear").cv.height') === E('foeSpriteSheet("bear").fh'),
   E('foeSpriteSheet("bear").cv.width') + 'x' + E('foeSpriteSheet("bear").cv.height'));
ok('an unknown name gives null rather than throwing',
   E('foeSpriteSheet("nope") === null') === true);

head('the yaw mapping');
// rasterCar keeps faces whose normal has +y, so the camera is on +y and a
// model's +x nose points at it at yaw PI/2 - column n/4. The artist drew the
// bear's front at cell 0, so the mapping has to rotate one onto the other.
ok('game frame n/4 picks the artist\'s FRONT cell',
   E('foeSpriteCol(foeSpriteSheet("bear"), foeSpriteSheet("bear").n/4)') === 0,
   'got ' + E('foeSpriteCol(foeSpriteSheet("bear"), foeSpriteSheet("bear").n/4)'));
ok('every game frame maps to a distinct cell (no doubled or dead views)',
   E('(function(){const s=foeSpriteSheet("bear");const c=new Set();' +
     'for(let i=0;i<s.n;i++)c.add(foeSpriteCol(s,i));return c.size;})()') === E('FOE_SPRITES.bear.n'));
ok('and stays in range for a negative or oversized frame',
   E('(function(){const s=foeSpriteSheet("bear");' +
     'return foeSpriteCol(s,-3)>=0 && foeSpriteCol(s,-3)<s.n && foeSpriteCol(s,99)<s.n;})()') === true);

head('a sprite foe draws');
// spawned by hand, beside a samurai, because CITY_BEARS is off
ok('one can be put in the world',
   E(`(function(){
        const m = foes[0]; if(!m) return 'no foe to stand beside';
        const b = spawnFoe(m.x + 20, m.y, 0);
        b.sprite = 'bear';
        return !!foes.find(f => f.sprite === 'bear');
      })()`) === true);
ok('from all 16 yaws, in both panes, without throwing',
   E(`(function(){
        const b = foes.find(f => f.sprite === 'bear'); let n = 0;
        for(let a = 0; a < 16; a++){
          b.a = a/16*Math.PI*2;
          drawFoeBillboard(b, 160, 120, 4, 200, b.x - 100, b.y);
          drawFoe2D(b); n += 2;
        }
        return n;
      })()`) === 32);
ok('through the hit flash, which goes down the shared hitFrame path',
   E(`(function(){
        const b = foes.find(f => f.sprite === 'bear'); b.hurtFlash = 1;
        drawFoeBillboard(b, 160, 120, 4, 200, b.x - 100, b.y); drawFoe2D(b);
        b.hurtFlash = 0; return true;
      })()`) === true);
ok('and while walking, which is when the bob applies',
   E(`(function(){
        const b = foes.find(f => f.sprite === 'bear'); b.walk = true; b.phase = 0.37;
        drawFoeBillboard(b, 160, 120, 4, 200, b.x - 100, b.y); return true;
      })()`) === true);
ok('he takes damage like anything else',
   E(`(function(){
        const b = foes.find(f => f.sprite === 'bear');
        foeDamage(b, FOE.HP + 1, -1);
        return b.dead === true;
      })()`) === true);

head('the spawner, only when he is switched on');
if (E('CITY_BEARS.ON')) {
  E('clearFoeWorld()'); E('stage = "run"'); E('startMatch(1)'); frame(1); E('skipToCity()'); frame(30);
  ok('four bears reach the city', E('foes.filter(f => f.sprite === "bear").length') === E('CITY_BEARS.COUNT'),
     'want ' + E('CITY_BEARS.COUNT') + ' got ' + E('foes.filter(f => f.sprite === "bear").length'));
  ok('each is on a patrol route', E('foes.filter(f=>f.sprite==="bear").every(f=>!!f.route)') === true);
  ok('they are spread out, not stacked',
     E('new Set(foes.filter(f=>f.sprite==="bear").map(f=>Math.round(f.x)+","+Math.round(f.y))).size')
     === E('CITY_BEARS.COUNT'));
  ok('and placed once, however long you stand there',
     (frame(120), E('foes.filter(f => f.sprite === "bear").length')) === E('CITY_BEARS.COUNT'));
} else {
  console.log('  --   skipped: CITY_BEARS.ON is false (set it, and re-add the');
  console.log('       <script> to index.html, to cover the spawner too)');
}

console.log(`\n${total - fails}/${total} passed`);
const wrote = flog.flush(total);
if (wrote) console.log('failures appended to ' + wrote);
process.exit(fails ? 1 : 0);
