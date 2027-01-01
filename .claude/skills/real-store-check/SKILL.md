---
name: real-store-check
description: Run the pcv ledger over the real pi session store and print only aggregates. Use after a change of the ledger, the pi adapter or the contract, because fixtures show only the cases that someone thought of.
metadata:
  version: "1.0.0"
---

# Check against the real store

1. Build: `npm run build`.
2. Run `node .claude/skills/real-store-check/check.mjs ~/.pi/agent`. It reads only the `.jsonl` files below `sessions` and writes nothing.
3. Expect no `THROW` and no `BAD` line, and empty `unknown types` and `missing` lists. Look into each one that is there.
4. For an open contract question, count first how often the case occurs. Write a small script in a temp folder that prints only counts, type names and field names. Never print text, titles, paths or ids.
5. Do not commit the numbers. Say in your report what they show.
