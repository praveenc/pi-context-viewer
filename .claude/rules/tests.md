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
- When a property test also sets a limit on how often it reaches a case, use `assertWithCoverage`. A limit on random cases fails now and then.
- Tests use temporary folders. No test reads the real pi store.
