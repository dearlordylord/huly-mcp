module requestClientLeaseTest {
  import requestClientLease.* from "./request-client-lease"

  // Each transition is one-shot. The fixed-point assertion also guards this bound.
  pure def expand(states: Set[Lease], lateAcquire: bool, lateClose: bool): Set[Lease] =
    states.union(states.map(s => successors(s, lateAcquire, lateClose)).flatten())

  pure def reachable(lateAcquire: bool, lateClose: bool): Set[Lease] =
    1.to(6).fold(Set(initial), (states, _) => expand(states, lateAcquire, lateClose))

  run fixedTest = {
    val states = reachable(false, false)
    assert(and {
      expand(states, false, false) == states,
      states.exists(s => s.acquired and s.drained),
      states.forall(s => closeSingleFlight(s) and oneOwnerPerAcquiredLease(s)),
    })
  }

  run buggyAcquireTest =
    assert(reachable(true, false).exists(s => not(oneOwnerPerAcquiredLease(s))))

  run buggyCloseTest =
    assert(reachable(false, true).exists(s => not(closeSingleFlight(s))))
}
