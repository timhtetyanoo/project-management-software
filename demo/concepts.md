## Reach

```yaml
id: C-1
```

A stretch of canal held at one water level. The lock joins an upper reach to a lower one; the difference between their levels is the head the lock has to bridge.

## Chamber

```yaml
id: C-2
attributes:
  length: metres
  width: metres
```

The enclosed basin between the two gates, which a vessel enters and which is then filled or emptied to raise or lower it. Its usable length and width set the largest vessel the lock can pass.

## Gate

```yaml
id: C-3
```

A barrier at each end of the chamber, holding back the water of the reach beyond it. A gate can only be opened when the levels either side of it are equal.

## Sill

```yaml
id: C-4
```

The ledge a gate closes against at the bottom of the chamber. The depth of water over the sill at low level limits the draught of vessel the lock can take.

## Paddle

```yaml
id: C-5
```

A sluice that lets water into or out of the chamber without opening a gate. Working the paddles is how the chamber is levelled with the reach a vessel is about to enter.

## Head

```yaml
id: C-6
```

The difference in water level between the two reaches. It determines how much water each cycle consumes and how long filling and emptying take.

## Lock cycle

```yaml
id: C-7
```

One complete passage of a vessel: level the chamber with the reach it is in, open that gate, admit the vessel, close the gate, level with the far reach, open the far gate, release the vessel.

## Pound lock

```yaml
id: C-8
```

The lock as a whole: a chamber closed by a gate at each end, with paddles to fill and empty it. Named for the pound of water it impounds between the gates.

## Upper reach

```yaml
id: C-9
```

The reach on the high side of the lock. A vessel leaving it descends; a vessel entering it has been raised.

## Lower reach

```yaml
id: C-10
```

The reach on the low side of the lock, and where the water from each descending cycle ends up.

## Pound

```yaml
id: C-11
```

The older word for a reach — the impounded level between two locks. Still current among boatmen, and the origin of "pound lock".

# Relations

```yaml
relations:
  - { from: C-1, relation: is-related, to: C-6 }
  - { from: C-2, relation: is-a-kind-of, to: C-6 }
  - { from: C-3, relation: is-related, to: C-4 }
  - { from: C-7, relation: is-related, to: C-8 }
  - { from: C-8, relation: consists-of, to: C-2, multiplicity: { source: "1", target: "1" } }
  - { from: C-8, relation: consists-of, to: C-3, multiplicity: { source: "1", target: 1..* } }
  - { from: C-8, relation: consists-of, to: C-5, multiplicity: { source: "1", target: 1..* } }
  - { from: C-9, relation: is-a-kind-of, to: C-1 }
  - { from: C-10, relation: is-a-kind-of, to: C-1 }
  - { from: C-11, relation: synonym, to: C-1 }
```
