## Interlock integrity when a component fails

```yaml
id: AC-1
requirements:
  - R-2
  - R-5
```

The gates must stay interlocked and a stop must hold even when a sensor, the controller or its power fails. How is safety kept independent of the parts that can fail?

## Trustworthy water levels

```yaml
id: AC-2
requirements:
  - R-1
  - R-3
```

Opening a gate and sizing the sill both rest on knowing the water levels. What if a level reading is wrong or stale?

## A predictable operator interface

```yaml
id: AC-3
requirements:
  - R-4
```

The operator should only ever be offered the next valid step. Where does the cycle's sequence live, and how is it enforced?

## Cycle time against filling rate

```yaml
id: AC-4
requirements:
  - R-6
```

Faster filling shortens the cycle but churns the chamber. How fast can the paddles safely let water in?
