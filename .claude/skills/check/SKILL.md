---
name: check
description: Run the pcv gate (static, unit, build) and the smoke test of the built app with short output. Use before every commit, after a merge of worker output, and when asked whether pcv works.
metadata:
  version: "1.1.1"
---

# Check pcv

1. Run the three gates at the same time. Keep the output in files and print only the exit codes.

   ```sh
   T=$(mktemp -d) || exit 1
   node scripts/verify.mjs --part static >$T/static.log 2>&1 & a=$!
   node scripts/verify.mjs --part unit >$T/unit.log 2>&1 & b=$!
   npm run build >$T/build.log 2>&1 & c=$!
   wait $a; s=$?; wait $b; u=$?; wait $c; d=$?; echo "static $s unit $u build $d"
   grep -hE 'Tests |FAIL' $T/unit.log | sort -u | head -20
   if [ $s$u$d = 000 ]; then rm -r $T; else echo "logs in $T"; fi
   ```

2. On a failure, read only the failing part of that log. Do not print a whole log. Then remove the folder of the logs.
3. When `src/server`, `src/cli` or `src/core/adapter` changed, start the built app on an empty folder, never on the real pi folder:

   ```sh
   H=$(mktemp -d) || exit 1; mkdir $H/sessions
   node dist/cli/pcv.js --port 4699 --pi-home $H >$H.log 2>&1 & P=$!
   for i in $(seq 20); do curl -s -o /dev/null http://127.0.0.1:4699/healthz && break; sleep .3; done
   curl -s -o /dev/null -w 'health %{http_code}\n' http://127.0.0.1:4699/healthz
   curl -s -o /dev/null -w 'foreign host %{http_code}\n' -H 'Host: evil.example' http://127.0.0.1:4699/healthz
   if command -v lsof >/dev/null; then lsof -nP -a -p $P -iTCP -sTCP:LISTEN | awk 'NR>1 {print $9}'; else ss -ltnp | grep "pid=$P," | awk '{print $4}'; fi
   kill $P; wait $P; find $H -type f | wc -l; rm -r $H $H.log
   ```

   Expect 200, 403, `127.0.0.1:4699` only, and 0 files.
4. When the page, the server or the adapter changed, run `node scripts/verify.mjs --part e2e` after the build, not at the same time: both use `dist`.
5. When the look changed, take screenshots of fixture sessions in light and dark and look at them. Never take a screenshot of a real session.
6. Report what you did not check.
