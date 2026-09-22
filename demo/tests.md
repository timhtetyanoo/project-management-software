## Gate stays shut across a level difference

```yaml
id: T-1
result: unknown
verifies:
  - FR-1
```

```gherkin
Scenario: Gate stays shut across a level difference
  Given 100 mm between the chamber and the upper reach
  When the operator commands the upper gate open
  Then the gate stays shut
  And the panel shows the level difference
```

## Opening one gate locks the other

```yaml
id: T-2
result: pass
verifies:
  - FR-2
```

```gherkin
Scenario: Opening one gate locks the other
  Given the upper gate is open
  When the operator commands the lower gate open
  Then the lower gate stays shut
  And it can open only once the upper gate is shut
```

## Water over the sill at low level

```yaml
id: T-3
result: unknown
verifies:
  - FR-3
```

```gherkin
Scenario: Water over the sill at low level
  Given the pound at its lowest working level
  When the depth over each sill is surveyed
  Then every sill has at least 2.5 m of water over it
```

## Emergency stop during filling

```yaml
id: T-4
result: fail
verifies:
  - FR-5
```

```gherkin
Scenario: Emergency stop during filling
  Given the chamber is half filled
  When the operator presses the emergency stop
  Then all paddles close within 5 seconds
  And the gates hold their position
```

## Full cycle timing

```yaml
id: T-5
result: unknown
verifies:
  - QR-1
```

```gherkin
Scenario: Full cycle timing
  Given the reference vessel
  When ten up and ten down cycles are run
  Then every cycle completes within 12 minutes
```
