---- MODULE RequestClientLease ----
EXTENDS Naturals
\* Models: src/mcp/request-client-lifecycle.ts
\* Model source SHA256: 79f70bb0cc807747b3bdf7c5ad298bee9c5e11c84387758c963f6b3cb97580bd
\* One lease, one reentrant callback per synchronous window, no retained users.
\* Both windows are driven by test/mcp/request-client-lifecycle.property.test.ts.
\* Acquisition and cleanup may settle later. This model bounds them to successful
\* settlement and checks ownership at drain. The Vitest suite covers errors and retain.
CONSTANTS LateAcquirePublication, LateClosePublication
VARIABLES acquiring, acquired, pending, closing, aborting, reentered, closes, captures, drained

vars == <<acquiring, acquired, pending, closing, aborting, reentered, closes, captures, drained>>

Init ==
  /\ acquiring = FALSE /\ acquired = FALSE /\ pending = FALSE
  /\ closing = FALSE /\ aborting = FALSE /\ reentered = FALSE
  /\ closes = 0 /\ captures = 0 /\ drained = FALSE

BeginAcquire ==
  /\ ~acquiring /\ ~acquired /\ ~closing
  /\ acquiring' = TRUE /\ pending' = ~LateAcquirePublication
  /\ UNCHANGED <<acquired, closing, aborting, reentered, closes, captures, drained>>

ReturnFromAcquire ==
  /\ acquiring /\ ~aborting
  /\ acquiring' = FALSE /\ acquired' = TRUE /\ pending' = TRUE
  /\ UNCHANGED <<closing, aborting, reentered, closes, captures, drained>>

BeginClose ==
  /\ ~closing
  /\ closing' = TRUE /\ aborting' = TRUE
  /\ closes' = IF LateClosePublication THEN 0 ELSE 1
  /\ captures' = IF pending THEN 1 ELSE 0
  /\ UNCHANGED <<acquiring, acquired, pending, reentered, drained>>

ReenterFromAbort ==
  /\ aborting /\ ~reentered
  /\ reentered' = TRUE
  /\ closes' = IF closes = 0 THEN 1 ELSE closes
  /\ captures' = IF closes = 0 /\ pending THEN captures + 1 ELSE captures
  /\ UNCHANGED <<acquiring, acquired, pending, closing, aborting, drained>>

ReturnFromClose ==
  /\ aborting
  /\ aborting' = FALSE
  /\ closes' = IF LateClosePublication THEN closes + 1 ELSE closes
  /\ UNCHANGED <<acquiring, acquired, pending, closing, reentered, captures, drained>>

Drain ==
  /\ closing /\ ~aborting /\ ~acquiring /\ ~drained
  /\ drained' = TRUE
  /\ UNCHANGED <<acquiring, acquired, pending, closing, aborting, reentered, closes, captures>>

Next == BeginAcquire \/ ReturnFromAcquire \/ BeginClose \/ ReenterFromAbort \/ ReturnFromClose \/ Drain
Spec == Init /\ [][Next]_vars

CloseSingleFlight == closes <= 1
OneOwnerPerAcquiredLease == drained => captures = (IF acquired THEN 1 ELSE 0)
====
