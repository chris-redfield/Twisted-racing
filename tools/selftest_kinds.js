#!/usr/bin/env node
// Checks FOE_KINDS - the city's population being a MIX of the three models
// (sentry, samurai, droid) rather than sentries everywhere.
//
//   node tools/selftest_kinds.js
//
// What matters here and is easy to get wrong:
//   * the weights actually come out in the drawn proportions;
//   * a spot keeps its model when its chunk is unloaded and planned again -
//     the whole reason the kind is HASHED from the plan key instead of drawn
//     from the planner's rng;
//   * a samurai is melee WHEREVER he spawns, because the katana belongs to the
//     model and not to the gate crowd that first used it;
//   * the quest formations are left alone.
'use strict';
const path = require('path');
const { load } = require('./headless.js');
// every FAILURE also goes to selftest-failures.log - see tools/selftest_log.js
const flog = require('./selftest_log.js').open('selftest_kinds');

const g = load(path.join(__dirname, '..', 'index.html'));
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

head('the three models are loaded and listed');
ok('all three carves are in SPRITEVOX',
   E('!!SPRITEVOX["sentry@96"] && !!SPRITEVOX["samurai@144"] && !!SPRITEVOX["droid@144"]'));
ok('FOE_KINDS offers three', E('foeKindList().length') === 3);
ok('a kind whose carve is missing is dropped, not spawned empty',
   E(`(function(){
        const keep = FOE_KINDS.LIST.slice();
        FOE_KINDS.LIST = keep.concat([{VOX:'nosuchmodel@1', W: 99}]);
        const n = foeKindList().length;
        FOE_KINDS.LIST = keep;
        return n;
      })()`) === 3);

head('the weights come out');
const dist = JSON.parse(E(`(function(){
  const c = {};
  for(let k = 0; k < 400; k++) for(let bi = 0; bi < 8; bi++) for(let i = 0; i < 4; i++){
    const e = foeKindAt(hash3(k, 1, bi*64 + i + 1)); c[e.VOX] = (c[e.VOX]||0) + 1;
  }
  return JSON.stringify(c);
})()`));
const tot = Object.values(dist).reduce((a, b) => a + b, 0);
const pc = v => (100*(dist[v]||0)/tot).toFixed(1) + '%';
console.log(`       over ${tot} spots: sentry ${pc('sentry@96')}  samurai ${pc('samurai@144')}  droid ${pc('droid@144')}`);
ok('sentry lands near its 3/5 weight', Math.abs(dist['sentry@96']/tot - 0.6) < 0.03, pc('sentry@96'));
ok('samurai near 1/5', Math.abs(dist['samurai@144']/tot - 0.2) < 0.03, pc('samurai@144'));
ok('droid near 1/5', Math.abs(dist['droid@144']/tot - 0.2) < 0.03, pc('droid@144'));

head('into the city');
E('stage = "run"'); E('startMatch(1)'); frame(1); E('skipToCity()'); frame(90);
const inCity = JSON.parse(E(`(function(){
  const c = {}; for(const f of foes){ if(f.turret) continue;
    const v = f.vox || '(none)'; c[v] = (c[v]||0) + 1; } return JSON.stringify(c);
})()`));
console.log('       on foot: ' + Object.entries(inCity).map(([k, v]) => k + ' ' + v).join('   '));
ok('sentries are out there', (inCity['sentry@96'] || 0) > 0);
ok('so are samurai', (inCity['samurai@144'] || 0) > 0);
ok('so are droids', (inCity['droid@144'] || 0) > 0);
// turrets are excluded above on purpose: they come from VOXTURRETS and never
// carry a SPRITEVOX name, so counting them here would read as a bug
ok('only the quest guards go without a model, and they are meant to',
   E('foes.filter(f => !f.turret && !f.vox).every(f => !!f.guard)'),
   E('foes.filter(f => !f.turret && !f.vox && !f.guard).length') + ' unexplained');
ok('the quest formations stayed sentries (FOE_KINDS.GUARDS is false)',
   E('foes.filter(f => f.guard).every(f => !f.vox || f.vox.indexOf("sentry") === 0)'));

head('the model travels with the body, not with the spawner');
ok('every samurai is melee - a katana must never fire a bolt',
   E('foes.filter(f => f.vox && f.vox.indexOf("samurai") === 0).every(f => f.melee === true)'),
   E('foes.filter(f => f.vox && f.vox.indexOf("samurai") === 0 && !f.melee).length') + ' unarmed');
ok('nothing else is melee',
   E('foes.filter(f => !f.guard && f.vox && f.vox.indexOf("samurai") !== 0).every(f => !f.melee)'));

head('a spot keeps its model across an unload');
const kn = E('Math.floor(cityTarget().y/CITY_CH)');
ok('the standers re-plan identically',
   E(`(function(){
        const f = () => foeChunkPlan(${kn}, 1).filter(p => p.kind).map(p => p.key + '=' + p.kind.VOX).join(',');
        const a = f(); foePlans.delete('${kn}:1'); const b = f();
        return a.length > 0 && a === b;
      })()`),
   E(`foeChunkPlan(${kn},1).filter(p=>p.kind).length`) + ' planned');
ok('and so do the walkers',
   E(`(function(){
        const f = () => walkChunkPlan(${kn}, 1).filter(r => r.kind).map(r => r.key + '=' + r.kind.VOX).join(',');
        const a = f(); walkPlans.delete('${kn}:1'); const b = f();
        return a === b;
      })()`));

head('every model gets its sheet filled in the background');
ok('foeWarm reaches more than the default model',
   E(`(function(){
        for(const f of foes.slice(0, 60)) if(!f.turret) drawFoeBillboard(f, 160, 120, 4, 200, f.x - 80, f.y);
        for(let i = 0; i < 200; i++) foeWarm();
        return Object.keys(foeSheets).length;
      })()`) >= 3,
   'sheets: ' + E('Object.keys(foeSheets).join(" ")'));
ok('and they all draw, from every yaw',
   E(`(function(){
        let n = 0;
        for(const f of foes){ if(f.turret) continue;
          for(let a = 0; a < 16; a++){ f.a = a/16*Math.PI*2;
            drawFoeBillboard(f, 160, 120, 4, 200, f.x - 100, f.y); n++; } }
        return n > 0;
      })()`) === true);

head('nobody walks backwards');
// Measured, not asserted on the maths: for every routed walker, compare where
// it actually MOVES over a quarter second against the heading it is drawn at.
// A backwards walker has those two about 180 apart.
//
// This caught a real one. walkAt's there-and-back branch passed `dir` (out vs
// returning) to ringPoint without the sign of `span` (which way round the ring
// the route goes), so every negative-span walker faced the way it came: 23 of
// 23 of them, about a third of the city's movers, for as long as movers have
// existed. Loops and positive spans were always right, which is why it hid.
const walkDirs = JSON.parse(E(`(function(){
  const o = { fwd:0, back:0, still:0, backKeys:[] };
  for(const f of foes){
    if(!f.route) continue;
    const t0 = matchTime, p0 = walkAt(f.route, t0), p1 = walkAt(f.route, t0 + 0.25);
    const mx = p1.x - p0.x, my = p1.y - p0.y, len = Math.hypot(mx, my);
    if(len < 1e-6){ o.still++; continue; }
    const d = (mx/len)*Math.cos(p0.a) + (my/len)*Math.sin(p0.a);
    if(d < 0){ o.back++; if(o.backKeys.length < 5) o.backKeys.push(f.key + ' span=' + f.route.span); }
    else o.fwd++;
  }
  return JSON.stringify(o);
})()`));
console.log(`       ${walkDirs.fwd} facing their travel, ${walkDirs.back} backwards, ${walkDirs.still} standing`);
ok('every walker faces the way it is going', walkDirs.back === 0,
   walkDirs.back + ' backwards: ' + walkDirs.backKeys.join('; '));
ok('and there were enough of them for that to mean something', walkDirs.fwd > 20,
   walkDirs.fwd + ' walkers');
ok('both directions round the ring are represented, so the fix is exercised',
   E(`(function(){
        let pos = 0, neg = 0;
        for(const f of foes) if(f.route && !f.route.loop){ (f.route.span >= 0 ? pos++ : neg++); }
        return pos > 0 && neg > 0;
      })()`) === true);

console.log(`\n${total - fails}/${total} passed`);
const wrote = flog.flush(total);
if (wrote) console.log('failures appended to ' + wrote);
process.exit(fails ? 1 : 0);
