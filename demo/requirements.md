## Level the chamber before a gate opens

```yaml
id: R-1
tag: level-before-open
status: approved
priority: must
needs:
  - N-1
  - N-3
```

A gate shall open only when the water on its two sides is within 20 mm.

## Interlock the two gates

```yaml
id: R-2
tag: gate-interlock
status: approved
priority: must
needs:
  - N-3
```

While either gate is open, the other gate shall not open.

## Enough water over the sill for laden barges

```yaml
id: R-3
tag: sill-depth
status: reviewed
priority: must
needs:
  - N-2
```

At low level, the water over each sill shall be at least 2.5 m deep.

## Guide the operator through a fixed sequence

```yaml
id: R-4
tag: fixed-sequence
status: reviewed
priority: should
needs:
  - N-4
  - N-6
```

The controls shall offer only the next step of the cycle, in the same order every time.

## Stop safely on demand

```yaml
id: R-5
tag: safe-stop
status: draft
priority: must
needs:
  - N-5
```

On an emergency stop, the paddles shall close and the gates hold where they are.

## Complete a cycle within twelve minutes

```yaml
id: R-6
tag: cycle-time
type: non-functional
quality: performance efficiency
status: draft
priority: should
needs:
  - N-7
```

A full up or down cycle, with an average vessel, shall take no more than 12 minutes.
