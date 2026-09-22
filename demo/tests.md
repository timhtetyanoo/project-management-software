## Gate stays shut across a level difference

```yaml
id: T-1
result: pass
verifies:
  - FR-1
```

With 100 mm between the chamber and the reach, command the gate open; it must refuse.

## Opening one gate locks the other

```yaml
id: T-2
result: pass
verifies:
  - FR-2
```

Open the upper gate, then command the lower gate open; it must refuse until the upper gate is shut.

## Water over the sill at low level

```yaml
id: T-3
result: unknown
verifies:
  - FR-3
```

Survey the depth over each sill with the pound at its lowest working level.

## Emergency stop during filling

```yaml
id: T-4
result: fail
verifies:
  - FR-5
```

Press the emergency stop halfway through filling; the paddles must close within 5 seconds.

## Full cycle timing

```yaml
id: T-5
result: unknown
verifies:
  - QR-1
```

Time ten up and ten down cycles with the reference vessel.
