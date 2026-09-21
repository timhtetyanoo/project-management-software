---
artifact: stakeholder
module: Stakeholders
---

## Skipper

```yaml
id: SH-1
type: primary
```

Operates a vessel on the Tuevaart canal and needs to get through the lock. Ranges from single-handed leisure crews to laden commercial barges; assume no training on the lock's controls.

## Lock Operator

```yaml
id: SH-2
type: primary
```

Works the lock from the control cabin, often for hours at a stretch and in poor weather. Responsible for each cycle, so bears the consequences of any mistake the controls permit.

## Waterway Authority

```yaml
id: SH-3
type: secondary
```

Owns the lock and answers for canal throughput and for incidents. Cares about the lock's availability and its safety record, not about its controls.

## Safety Inspector

```yaml
id: SH-4
type: secondary
```

Certifies the lock for operation and re-inspects periodically. Needs evidence that the interlocks cannot be defeated, not an assurance that they usually work.

## Maintenance Engineer

```yaml
id: SH-5
type: primary
```

Services gates, valves and the control system, usually on a scheduled outage but sometimes at short notice with a vessel in the chamber.
