---
paths:
  - "tests/**/*"
  - "fixtures/**/*"
  - "scripts/**/*"
---

# Tests and fixtures

- Every value in a fixture or a test is invented. Never copy from a real session.
- Do not edit a golden file to make a test pass. Work out from the contract which side is wrong.
- Put the acceptance criterion id in the test name, for example `AC-03 …`.
- Always `await fc.assert(...)`. One that is not awaited passes every test.
- Tests use temporary folders. No test reads the real pi store.
