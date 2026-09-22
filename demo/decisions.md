## Hard-wired safety interlock, independent of the controller

```yaml
id: AD-1
status: accepted
addresses:
  - AC-1
```

Gate and paddle interlocks are wired in relays outside the controller, so no software fault can open both gates. The controller requests; the interlock permits. Accepted cost: interlock logic changes need wiring changes.

## Three level sensors per reach, two-out-of-three vote

```yaml
id: AD-2
status: accepted
addresses:
  - AC-2
```

Each reach and the chamber get three independent level sensors; a reading is used only when two agree within tolerance. A disagreement stops the cycle and alarms. Accepted cost: more sensors to maintain.

## The cycle as a state machine the interface follows

```yaml
id: AD-3
status: proposed
addresses:
  - AC-3
```

The lock cycle is an explicit state machine in the controller, and the operator panel shows only the transitions valid from the current state.
