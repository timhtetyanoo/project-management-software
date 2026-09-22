## Hard-wired safety interlock, independent of the controller

```yaml
id: AD-1
status: accepted
addresses:
  - AC-1
```

### Context

lock controller, which opens gates and paddles on the operator's command,

### Decision

to wire the gate and paddle interlocks in relays outside the controller, so the controller requests and the interlock permits,

### Alternatives

to enforce the interlocks in the controller's software,

### Criteria

no software fault ever opening both gates at once,

### Drawbacks

that a change to the interlock logic is a wiring change.

## Three level sensors per reach, two-out-of-three vote

```yaml
id: AD-2
status: accepted
addresses:
  - AC-2
```

### Context

level measurement in the chamber and both reaches,

### Decision

to fit three independent level sensors to each and use a reading only when two agree within tolerance, stopping the cycle on a disagreement,

### Alternatives

a single sensor with range checks, or a duplex pair,

### Criteria

levels the controller can trust without an operator checking them,

### Drawbacks

more sensors to buy and maintain.

### Trade-off analysis

| Criterion | Weight | Two-out-of-three | Duplex pair | Single sensor |
| --- | --: | --: | --: | --: |
| Safety | 0.5 | 5 | 3 | 1 |
| Availability | 0.3 | 5 | 2 | 3 |
| Cost | 0.2 | 2 | 4 | 5 |

## The cycle as a state machine the interface follows

```yaml
id: AD-3
status: proposed
addresses:
  - AC-3
```

### Context

operator panel,

### Decision

to make the lock cycle an explicit state machine in the controller, with the panel offering only the transitions valid from the current state,

### Criteria

an interface that never offers a step the lock cannot take.
