## Waterway Authority

```yaml
id: P-1
tag: rws
type: entity
role: Sponsor and asset owner
represents: SH-3
channel: [email, meeting]
interest: 97
power: 83
registered: 2026-02-03
```

Owns the canal and pays for the renewal. Its asset manager chairs the monthly review and signs off each stage. The same body appears in the product half as a stakeholder, where it stands for an interest the lock has to serve rather than for the people in the room.

## Harbourmaster, Tuevaart

```yaml
id: P-2
tag: hm
type: person
role: Operator of the waterway
represents: SH-2
channel: [phone, whatsapp]
interest: 80
power: 34
registered: 2026-02-10
```

Runs the water day to day and takes the calls when a closure surprises somebody. Cares more than anyone and decides very little, so the job is to keep them told.

## Safety Inspectorate

```yaml
id: P-3
tag: insp
type: entity
role: Certifying authority
represents: SH-4
channel: [meeting]
interest: 6
power: 82
registered: 2026-02-24
```

Certifies the lock before it may carry traffic. Uninterested in how the work goes and able to stop it at the end, which is the awkward combination: keep them satisfied, and never surprise them.

## Hydraulics contractor

```yaml
id: P-4
tag: acme
type: entity
role: Gate fabrication and installation
channel: [email, teams]
interest: 90
power: 71
registered: 2026-04-07
```

Fabricates and installs the gates. Holds the schedule in its hands from November onwards.

## Barge operators' association

```yaml
id: P-5
tag: boa
type: entity
role: Represents the traffic
represents: SH-1
channel: [email]
interest: 3
power: 6
registered: 2026-03-17
```

Speaks for the commercial traffic that pays the canal's way. Loud, and without a vote.

## Municipality of Tuevaart

```yaml
id: P-6
tag: muni
type: entity
role: Consents and local liaison
channel: [meeting]
interest: 22
power: 35
registered: 2026-03-02
```

Owns the towpath and the car park the site compound sits on. Needs to know, and little more.

# Communication plan

```yaml
plan:
  - { with: P-1, about: Progress against the baseline, how: meeting, when: monthly }
  - { with: P-4, about: Works coordination and the week ahead, how: teams, when: fortnightly }
  - { with: P-3, about: Evidence pack for certification, how: meeting, when: at milestones }
  - { with: P-2, about: Closures, how: phone, when: as needed }
  - { with: P-5, about: Bulletin on the works and the expected reopening, how: email, when: quarterly }
  - { with: P-6, about: Compound, how: meeting, when: quarterly }
```
