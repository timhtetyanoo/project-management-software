## Waterway Authority

```yaml
id: P-1
tag: rws
type: entity
channel: meeting
interest: 72
power: 92
registered: 2026-02-03
```

Owns the canal and pays for the renewal. Its asset manager chairs the monthly review and signs off each stage. The same body appears in the product half as a stakeholder, where it stands for an interest the lock has to serve rather than for the people in the room.

## Harbourmaster, Tuevaart

```yaml
id: P-2
tag: hm
type: person
channel: phone
interest: 86
power: 34
registered: 2026-02-10
```

Runs the water day to day and takes the calls when a closure surprises somebody. Cares more than anyone and decides very little, so the job is to keep them told.

## Safety Inspectorate

```yaml
id: P-3
tag: insp
type: entity
channel: meeting
interest: 38
power: 84
registered: 2026-02-24
```

Certifies the lock before it may carry traffic. Uninterested in how the work goes and able to stop it at the end, which is the awkward combination: keep them satisfied, and never surprise them.

## Hydraulics contractor

```yaml
id: P-4
tag: acme
type: entity
channel: email
interest: 48
power: 62
registered: 2026-04-07
```

Fabricates and installs the gates. Holds the schedule in its hands from November onwards.

## Barge operators' association

```yaml
id: P-5
tag: boa
type: entity
channel: email
interest: 80
power: 22
registered: 2026-03-17
```

Speaks for the commercial traffic that pays the canal's way. Loud, and without a vote.

## Municipality of Tuevaart

```yaml
id: P-6
tag: muni
type: entity
channel: letter
interest: 24
power: 28
registered: 2026-03-02
```

Owns the towpath and the car park the site compound sits on. Needs to know, and little more.

# Communication plan

```yaml
plan:
  - { with: P-1, about: Progress against the baseline, and anything that moves a date, how: meeting, when: monthly }
  - { with: P-4, about: Works coordination and the week ahead, how: video call, when: fortnightly }
  - { with: P-3, about: Evidence pack for certification, how: meeting, when: at milestones }
  - { with: P-2, about: Closures, diversions and anything a skipper will notice, how: phone, when: as needed }
  - { with: P-5, about: Bulletin on the works and the expected reopening, how: email, when: quarterly }
  - { with: P-6, about: Compound, towpath and parking, how: letter, when: quarterly }
```
