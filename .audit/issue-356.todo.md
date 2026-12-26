# Issue 356 implementation
- [ ] Reproduce issue-label storage-space failure with focused tests.
- [ ] Trace read/add/remove attachment ownership and choose focused correction.
- [ ] Implement shared issue attachment queries and mutation correction.
- [ ] Verify original read/filter behavior and mutation idempotency.
- [ ] Run focused checks and final check-all.
- [ ] Commit and provide independent reviewer evidence.

## Evidence
- Architect sketch chose existing helper ownership and issue-only dual-space queries over a new abstraction. Existing signatures preserved.
- Regression confirmed old project-only reader fails workspace label filter (expected TEST-7, got []).
- Focused issue/label tests pass 126; module-label/tag tests pass 27.
- Candidate 2b00c30f includes integration commits d460345c and c5a73e98.
- Full gate log /tmp/356-final.log in progress, build/typecheck/Effect diagnostics/circular/complexity/lint passed.
- Hook equivalents update-readme, lint-staged changed files, and gitleaks last three commits passed with no edits.
- Live verification pending local Huly availability.
- Plan variation: defer quadratic projection optimization since no measured need. Filtered read now obtains project candidate IDs first to avoid unrelated payloads and warnings.
