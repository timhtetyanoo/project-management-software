---
item-type: need
module: Needs
---

## Passage between reaches

```yaml
id: passage-between-reaches
status: approved
originator: skipper
priority: must
source: Tuevaart SRS, 2023-01-12
```

Skippers need to move their vessels between the upper and lower reaches, which sit
at different water levels. Without a lock the level difference makes the waterway
impassable at this point.

## Passage for laden barges

```yaml
id: laden-barge-passage
status: approved
originator: skipper
priority: must
source: Tuevaart SRS, 2023-01-12
```

Commercial traffic is the reason the canal earns its keep, and a laden barge sits
considerably deeper than a leisure craft. A lock that only passes shallow vessels
does not solve [[refines:passage-between-reaches]] for the traffic that matters.

## Both gates never open together

```yaml
id: gates-never-both-open
status: approved
originator: safety-inspector
priority: must
source: Waterways safety code, cl. 4.2
```

Opening both gates at once connects the two reaches directly and dumps the upper
reach into the lower. The inspector needs this to be impossible by construction
rather than by procedure — an operator must not be *able* to do it.

## Fixed, unsurprising operating sequence

```yaml
id: fixed-sequence
originator: lock-operator
priority: must
```

The operator needs the gates and valves to follow one fixed order every cycle, so
that a lapse in attention at hour six cannot put the lock into a state that needs
recovering from.

## Single-handed operation

```yaml
id: single-handed-operation
originator: skipper
priority: should
```

Most leisure craft arrive with one person aboard who cannot both hold the vessel
and work a control panel ashore. Passage should not require a second pair of hands.

## Throughput during peak season

```yaml
id: peak-throughput
originator: waterway-authority
priority: should
```

Summer weekends queue traffic at both reaches. The authority needs cycle time short
enough that a queue clears rather than grows, without trading away the interlocks
that [[refines:gates-never-both-open]] depends on.

## Safe stop at any point in the cycle

```yaml
id: safe-stop
originator: lock-operator
priority: must
```

The operator needs to halt the cycle at any moment — a vessel drifting, a line
fouled — and have the lock come to rest in a state that is safe to leave and
possible to resume from.

## Servicing without draining the pound

```yaml
id: service-without-draining
originator: maintenance-engineer
priority: could
```

Draining a reach to service a valve takes the lock out of use for days. Routine
servicing should be possible with the reaches at level.
