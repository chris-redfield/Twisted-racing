// selftest_log.js - append every selftest FAILURE to a file on disk.
//
// WHY THIS EXISTS. selftest_foe.js reported 512/514 three times on
// 2026-12-23/24 and passed every single time it was re-run to investigate, so
// the two failing check NAMES were never captured - only the count, scrolled
// past in a terminal. Three sightings, nothing to work with. A failure that
// cannot be reproduced on demand has to be caught the first time or not at
// all, so it goes to a file that survives the terminal.
//
// The file also records the things that would tell us WHY, since the two
// cheapest theories are already dead (the run is byte-reproducible, so it is
// not Math.random; and nothing in the test reaches the one real-time gate the
// game has, so it is not the wall clock). What is left is environmental, so:
// the load average, how long the run took, and the node version. If the
// failing runs turn out to be the slow ones under load, that shows up here
// without anyone having to be watching.
//
// Usage, from a selftest:
//     const log = require('./selftest_log.js').open('selftest_foe');
//     ...  log.fail(name, extra)  on each failure  ...
//     log.flush(total);           // writes only if something failed
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOG = path.join(__dirname, '..', 'selftest-failures.log');

function open(testName) {
  const fails = [];
  const t0 = Date.now();
  return {
    path: LOG,
    fail(name, extra) { fails.push({ name, extra }); },
    count() { return fails.length; },
    // Returns the log path if anything was written, else null.
    flush(total) {
      if (!fails.length) return null;
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      const load = os.loadavg().map(n => n.toFixed(2)).join(' ');
      let out = '\n';
      out += '=== ' + new Date().toISOString() + '  ' + testName + '  '
           + fails.length + ' FAILED of ' + total + ' ===\n';
      out += '    took ' + secs + 's   loadavg ' + load
           + '   cpus ' + os.cpus().length + '   node ' + process.version + '\n';
      for (const f of fails) {
        out += '    FAIL ' + f.name + (f.extra ? '   <- ' + f.extra : '') + '\n';
      }
      try {
        fs.appendFileSync(LOG, out);
        return LOG;
      } catch (e) {
        // never let logging break the test's own exit code
        console.error('(could not write ' + LOG + ': ' + e.message + ')');
        return null;
      }
    }
  };
}

module.exports = { open, LOG };
