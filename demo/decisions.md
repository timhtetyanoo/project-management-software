## Hard-wired safety interlock, independent of the controller

```yaml
id: AD-1
status: accepted
registered: 2026-03-02
source:
  - AC-1
```

### Context

lock controller, which opens gates and paddles on the operator's command,

### Concerns

the need for the interlock to hold whatever fails,

### Decision

to wire the gate and paddle interlocks in relays outside the controller,

### Alternatives

to enforce the interlocks in the controller's software,

### Criteria

no software fault ever opening both gates at once,

### Drawbacks

that a change to the interlock logic is a wiring change.

### Rationale

The controller requests; the interlock permits. Relay logic can be certified on its own, and it keeps holding when the controller is down or being replaced.

## Three level sensors per reach, two-out-of-three vote

```yaml
id: AD-2
status: accepted
registered: 2026-03-09
source:
  - AC-2
```

### Context

level measurement in the chamber and both reaches,

### Concerns

water levels the controller can act on without an operator checking them,

### Decision

to fit three independent level sensors to each and use a reading only when two agree,

### Alternatives

a single sensor with range checks, or a duplex pair,

### Criteria

safety and availability,

### Drawbacks

more sensors to buy and maintain.

### Rationale

A duplex pair can tell that the sensors disagree but not which is right, so it has to stop the cycle; two-out-of-three can outvote the faulty one and keep going.

| Criterion | Weight | Two-out-of-three | Duplex pair | Single sensor |
| --- | --: | --: | --: | --: |
| Safety | 0.5 | 5 | 3 | 1 |
| Availability | 0.3 | 5 | 2 | 3 |
| Cost | 0.2 | 2 | 4 | 5 |

### Log

- 2026-02-20: Sensor supplier asked for quotes on single, duplex and triple setups.
- 2026-03-06: Trade-off reviewed with the waterway authority.
- 2026-03-09: Accepted.

## The cycle as a state machine the interface follows

```yaml
id: AD-3
status: proposed
registered: 2026-04-14
source:
  - AC-3
```

### Context

operator panel,

### Concerns

an interface the operator can predict,

### Decision

to make the lock cycle an explicit state machine that the panel follows,

### Criteria

a panel that never offers a step the lock cannot take.
