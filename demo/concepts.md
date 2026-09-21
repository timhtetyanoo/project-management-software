---
item-type: concept
module: Concepts
---

## Reach

```yaml
id: reach
ref: 1
associates:
  - head
```

A stretch of canal held at one water level. The lock joins an upper reach to a lower one; the difference between their levels is the head the lock has to bridge.

## Chamber

```yaml
id: chamber
ref: 2
associates:
  - gate
  - paddle
```

The enclosed basin between the two gates, which a vessel enters and which is then filled or emptied to raise or lower it. Its usable length and width set the largest vessel the lock can pass.

## Gate

```yaml
id: gate
ref: 3
associates:
  - sill
  - reach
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
associates:
  - chamber
```

One complete passage of a vessel: level the chamber with the reach it is in, open that gate, admit the vessel, close the gate, level with the far reach, open the far gate, release the vessel.
