---
artifact: concept
module: Concepts
---

## Reach

```yaml
id: reach
ref: 1
is-related:
  - head
```

A stretch of canal held at one water level. The lock joins an upper reach to a lower one; the difference between their levels is the head the lock has to bridge.

## Chamber

```yaml
id: chamber
ref: 2
is-a-kind-of:
  - head
```

The enclosed basin between the two gates, which a vessel enters and which is then filled or emptied to raise or lower it. Its usable length and width set the largest vessel the lock can pass.

## Gate

```yaml
id: gate
ref: 3
is-related:
  - sill
```

A barrier at each end of the chamber, holding back the water of the reach beyond it. A gate can only be opened when the levels either side of it are equal.

## Sill

```yaml
id: sill
ref: 4
```

The ledge a gate closes against at the bottom of the chamber. The depth of water over the sill at low level limits the draught of vessel the lock can take.

## Paddle

```yaml
id: paddle
ref: 5
```

A sluice that lets water into or out of the chamber without opening a gate. Working the paddles is how the chamber is levelled with the reach a vessel is about to enter.

## Head

```yaml
id: head
ref: 6
```

The difference in water level between the two reaches. It determines how much water each cycle consumes and how long filling and emptying take.

## Lock cycle

```yaml
id: lock-cycle
ref: 7
is-related:
  - pound-lock
```

One complete passage of a vessel: level the chamber with the reach it is in, open that gate, admit the vessel, close the gate, level with the far reach, open the far gate, release the vessel.

## Pound lock

```yaml
id: pound-lock
ref: 8
consists-of:
  - to: chamber
    multiplicity:
      source: "1"
      target: "1"
  - to: gate
    multiplicity:
      source: "1"
      target: 1..*
  - to: paddle
    multiplicity:
      source: "1"
      target: 1..*
```

The lock as a whole: a chamber closed by a gate at each end, with paddles to fill and empty it. Named for the pound of water it impounds between the gates.

## Upper reach

```yaml
id: upper-reach
ref: 9
is-a-kind-of:
  - reach
```

The reach on the high side of the lock. A vessel leaving it descends; a vessel entering it has been raised.

## Lower reach

```yaml
id: lower-reach
ref: 10
is-a-kind-of:
  - reach
```

The reach on the low side of the lock, and where the water from each descending cycle ends up.

## Pound

```yaml
id: pound
ref: 11
synonym:
  - reach
```

The older word for a reach — the impounded level between two locks. Still current among boatmen, and the origin of "pound lock".
