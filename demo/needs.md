---
artifact: need
module: Needs
---

## Passage between reaches

```yaml
id: passage-between-reaches
ref: 1
status: approved
priority: must
registered: 2023-01-12
stakeholder: skipper
```

Skippers need to move their vessels between the upper and lower reaches, which sit at different water levels. Without a lock the level difference makes the waterway impassable at this point.

## Passage for laden barges

```yaml
id: laden-barge-passage
ref: 2
status: approved
priority: must
registered: 2023-01-12
stakeholder: skipper
```

Commercial traffic is the reason the canal earns its keep, and a laden barge sits considerably deeper than a leisure craft. A lock that only passes shallow vessels does not solve the problem for the traffic that matters.

## Both gates never open together

```yaml
id: gates-never-both-open
ref: 3
status: approved
priority: must
registered: 2023-02-03
expires: 2028-02-03
stakeholder: safety-inspector
```

Opening both gates at once connects the two reaches directly and dumps the upper reach into the lower. The inspector needs this to be impossible by construction rather than by procedure — an operator must not be *able* to do it.

## Fixed, unsurprising operating sequence

```yaml
id: fixed-sequence
ref: 4
status: reviewed
priority: must
registered: 2023-02-18
stakeholder: lock-operator
```

The operator needs the gates and valves to follow one fixed order every cycle, so that a lapse in attention at hour six cannot put the lock into a state that needs recovering from.

## Safe stop at any point in the cycle

```yaml
id: safe-stop
ref: 5
status: reviewed
priority: must
registered: 2023-02-18
stakeholder: lock-operator
```

The operator needs to halt the cycle at any moment — a vessel drifting, a line fouled — and have the lock come to rest in a state that is safe to leave and possible to resume from.

## Single-handed operation

```yaml
id: single-handed-operation
ref: 6
status: draft
priority: should
registered: 2023-06-04
stakeholder: skipper
```

Most leisure craft arrive with one person aboard who cannot both hold the vessel and work a control panel ashore. Passage should not require a second pair of hands.

## Throughput during peak season

```yaml
id: peak-throughput
ref: 7
status: draft
priority: should
registered: 2024-05-21
expires: 2026-12-31
stakeholder: waterway-authority
```

Summer weekends queue traffic at both reaches. The authority needs cycle time short enough that a queue clears rather than grows, without trading away the interlocks that safe operation depends on.

## Servicing without draining the pound

```yaml
id: service-without-draining
ref: 8
status: draft
priority: could
registered: 2024-09-02
stakeholder: maintenance-engineer
```

Draining a reach to service a valve takes the lock out of use for days. Routine servicing should be possible with the reaches at level.
