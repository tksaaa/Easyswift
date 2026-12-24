# Release checkpoint, 24 December 2026

Baseline 81909f0 plus local AI work. Commit 7220703 contains the separate public Worker and private application changes. Commit 3fa1d65 added responsive service selection and the rendered wash film. The follow-up removes the timeline and loops the film. See [test record](TEST_EXECUTION_REPORT.md), [findings](DEFECT_REGISTER.md) and [release gates](FINAL_READINESS_CERTIFICATION.md).

1. Retest settlement interruption and ensure a task can resume from its recorded receipt without a second provider call (07).
2. Recover original media in a separate test bucket before staff onboarding (12).
3. Add original team event timestamps alongside receipt timestamps, test delayed and out-of-order steps (13).
4. Rebuild the visual fixture, supply SEED_FILE and SEED_URL for that same local database, then run scripts/visual-qa.mjs for staff, teams, deep links and all themes (14).
5. Verify remaining requirement items individually. Exercise staging and perform the authorized activation checklist. Keep private routes closed in the standalone Worker.
