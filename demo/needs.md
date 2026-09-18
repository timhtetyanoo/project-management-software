---
item-type: need
module: Needs
---

## Passage between reaches

```yaml
id: passage-between-reaches
registered: 2023-01-12
status: approved
priority: must
originator: skipper
```

Skippers need to move their vessels between the upper and lower reaches, which sit at different water levels. Without a lock the level difference makes the waterway impassable at this point.

## Passage for laden barges

```yaml
id: laden-barge-passage
registered: 2023-01-12
status: approved
priority: must
originator: skipper
```

Commercial traffic is the reason the canal earns its keep, and a laden barge sits considerably deeper than a leisure craft. A lock that only passes shallow vessels does not solve [[refines:passage-between-reaches]] for the traffic that matters.

## Both gates never open together

```yaml
id: gates-never-both-open
registered: 2023-02-03
expires: 2028-02-03
status: approved
priority: must
originator: safety-inspector
```

Opening both gates at once connects the two reaches directly and dumps the upper reach into the lower. The inspector needs this to be impossible by construction rather than by procedure — an operator must not be *able* to do it.

## Fixed, unsurprising operating sequence

```yaml
id: fixed-sequence
registered: 2023-02-18
status: reviewed
priority: must
originator: lock-operator
```

The operator needs the gates and valves to follow one fixed order every cycle, so that a lapse in attention at hour six cannot put the lock into a state that needs recovering from.

## Safe stop at any point in the cycle

```yaml
id: safe-stop
registered: 2023-02-18
status: reviewed
priority: must
originator: lock-operator
```

The operator needs to halt the cycle at any moment — a vessel drifting, a line fouled — and have the lock come to rest in a state that is safe to leave and possible to resume from.

## Single-handed operation

```yaml
id: single-handed-operation
registered: 2023-06-04
status: draft
priority: should
originator: skipper
```

Most leisure craft arrive with one person aboard who cannot both hold the vessel and work a control panel ashore. Passage should not require a second pair of hands.

## Throughput during peak season

```yaml
id: peak-throughput
registered: 2024-05-21
expires: 2026-12-31
status: draft
priority: should
originator: waterway-authority
```

Summer weekends queue traffic at both reaches. The authority needs cycle time short enough that a queue clears rather than grows, without trading away the interlocks that [[refines:gates-never-both-open]] depends on.

## Servicing without draining the pound

```yaml
id: service-without-draining
registered: 2024-09-02
status: draft
priority: could
originator: maintenance-engineer
```

Draining a reach to service a valve takes the lock out of use for days. Routine servicing should be possible with the reaches at level.
