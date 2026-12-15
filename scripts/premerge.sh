#!/usr/bin/env bash
# The check before a merge is committed (run by the hooks in .githooks/, or by hand): version 0.7.0 went out with a game page that did not load, because two branches
# had each added the same line and git merged them without a conflict. Stops the commit when
#   1. a script of a page does not parse, imports a file that is not there or a name that is not exported (tests/js/pages.test.mjs),
#   2. a test of the game's own logic fails (node --test game/ tests/js),
# The browser checks of the old game (tools/playcheck.mjs, tools/simdrive.mjs) left with it; the game is looked at in a browser by hand (GAME-15).
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
echo "premerge: scripts of every page ..."
node --test tests/js/pages.test.mjs >/tmp/drift-premerge-$$.log 2>&1 || { grep -E "✖|SyntaxError|which" /tmp/drift-premerge-$$.log | head -20; echo "premerge: STOP, a page's script is broken (see above)"; rm -f /tmp/drift-premerge-$$.log; exit 1; }
echo "premerge: the game's tests ..."
node --test game/ tests/js >/tmp/drift-premerge-$$.log 2>&1 || { grep -E "^✖|AssertionError" /tmp/drift-premerge-$$.log | head -20; echo "premerge: STOP, tests fail"; rm -f /tmp/drift-premerge-$$.log; exit 1; }
echo "premerge: ok (scripts and tests; the pages are looked at in a browser by hand, GAME-15)"
