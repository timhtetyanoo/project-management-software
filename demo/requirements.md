## Level the chamber before a gate opens

```yaml
id: FR-1
tag: level_before_open
status: approved
priority: must
registered: 2024-10-07
needs:
  - N-1
  - N-3
```

A gate shall open only when the water on its two sides is within 20 mm.

## Interlock the two gates

```yaml
id: FR-2
tag: gate_interlock
status: approved
priority: must
registered: 2024-10-07
needs:
  - N-3
```

While either gate is open, the other gate shall not open.

## Enough water over the sill for laden barges

```yaml
id: FR-3
tag: sill_depth
status: reviewed
priority: must
registered: 2024-10-14
needs:
  - N-2
```

At low level, the water over each sill shall be at least 2.5 m deep.

## Guide the operator through a fixed sequence

```yaml
id: FR-4
tag: fixed_sequence
status: reviewed
priority: should
registered: 2024-11-04
needs:
  - N-4
  - N-6
```

The controls shall offer only the next step of the cycle, in the same order every time.

## Stop safely on demand

```yaml
id: FR-5
tag: safe_stop
status: draft
priority: must
registered: 2024-11-04
needs:
  - N-5
```

On an emergency stop, the paddles shall close and the gates hold where they are.

## Complete a cycle within twelve minutes

```yaml
id: QR-1
tag: cycle_time
quality: performance efficiency
status: draft
priority: should
registered: 2024-11-18
needs:
  - N-7
```

A full up or down cycle, with an average vessel, shall take no more than 12 minutes.

## Operate from the existing control cabin

```yaml
id: CR-1
tag: one_cabin
registered: 2024-10-01
```

The control system shall be operated from the existing control cabin on the upper gate; no second operating position is to be built.
