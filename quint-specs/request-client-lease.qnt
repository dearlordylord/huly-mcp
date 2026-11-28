// Models: src/mcp/request-client-lifecycle.ts
// Model source SHA256: 79f70bb0cc807747b3bdf7c5ad298bee9c5e11c84387758c963f6b3cb97580bd
// One lease, one nested abort callback, successful settlement, no retained users.
// Drain checks captured ownership. Vitest drives the callbacks and checks release.
module requestClientLease {
  type Lease = {
    acquiring: bool, acquired: bool, pending: bool,
    closing: bool, aborting: bool, reentered: bool,
    closes: int, captures: int, drained: bool
  }

  pure val initial: Lease = {
    acquiring: false, acquired: false, pending: false,
    closing: false, aborting: false, reentered: false,
    closes: 0, captures: 0, drained: false
  }

  pure def successors(s: Lease, lateAcquire: bool, lateClose: bool): Set[Lease] =
    (if (not(s.acquiring or s.acquired or s.closing))
      Set({ ...s, acquiring: true, pending: not(lateAcquire) }) else Set())
    .union(if (s.acquiring and not(s.aborting))
      Set({ ...s, acquiring: false, acquired: true, pending: true }) else Set())
    .union(if (not(s.closing))
      Set({ ...s, closing: true, aborting: true,
        closes: if (lateClose) 0 else 1, captures: if (s.pending) 1 else 0 }) else Set())
    .union(if (s.aborting and not(s.reentered))
      Set({ ...s, reentered: true,
        closes: if (s.closes == 0) 1 else s.closes,
        captures: if (s.closes == 0 and s.pending) s.captures + 1 else s.captures }) else Set())
    .union(if (s.aborting)
      Set({ ...s, aborting: false,
        closes: if (lateClose) s.closes + 1 else s.closes }) else Set())
    .union(if (s.closing and not(s.aborting or s.acquiring or s.drained))
      Set({ ...s, drained: true }) else Set())

  pure def closeSingleFlight(s: Lease): bool = s.closes <= 1
  pure def oneOwnerPerAcquiredLease(s: Lease): bool =
    not(s.drained) or s.captures == (if (s.acquired) 1 else 0)

  var lease: Lease
  action init = lease' = initial
  action step = {
    nondet nextLease = successors(lease, false, false).union(Set(lease)).oneOf()
    lease' = nextLease
  }
  invariant CloseSingleFlight = closeSingleFlight(lease)
  invariant OneOwnerPerAcquiredLease = oneOwnerPerAcquiredLease(lease)
  observation acquiredAndDrained = lease.acquired and lease.drained
}
