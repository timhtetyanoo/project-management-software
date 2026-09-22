## Interlock integrity when a component fails

```yaml
id: AC-1
cost: medium
risk: high
registered: 2025-01-13
requirements:
  - FR-2
  - FR-5
```

The gates must stay interlocked and a stop must hold even when a sensor, the controller or its power fails. How is safety kept independent of the parts that can fail?

## Trustworthy water levels

```yaml
id: AC-2
cost: high
risk: medium
registered: 2025-01-13
requirements:
  - FR-1
  - FR-3
```

Opening a gate and sizing the sill both rest on knowing the water levels. What if a level reading is wrong or stale?

## A predictable operator interface

```yaml
id: AC-3
cost: low
risk: medium
registered: 2025-02-03
requirements:
  - FR-4
```

The operator should only ever be offered the next valid step. Where does the cycle's sequence live, and how is it enforced?

## Cycle time against filling rate

```yaml
id: AC-4
cost: medium
risk: low
priority: low
registered: 2025-02-17
requirements:
  - QR-1
```

Faster filling shortens the cycle but churns the chamber. How fast can the paddles safely let water in?
