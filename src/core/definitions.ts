import type { RelationDef, Schema, TraceLinkDef } from './types.ts';

/** The one format every workspace follows: which artifacts exist, what their
 *  items hold, and how they link. It is the tool's, not a workspace's — every
 *  workspace has these artifacts and no others, so a workspace's files say only
 *  what is in it.
 *
 *  Declared as data, and read that way: the checks, the files and the screens
 *  all take their rules from here and never name an artifact themselves, so a
 *  new artifact or relation is an edit to this file and nothing else. */
/** The nine product quality characteristics of ISO/IEC 25010:2023, each with
 *  the sub-characteristics it covers. Written in our own words. */
const ISO_25010: Record<string, { description: string; covers: string[]; formerly?: string }> = {
  'functional suitability': {
    description: 'Does the system provide the functions its users need, and are the results right?',
    covers: ['completeness', 'correctness', 'appropriateness'],
  },
  'performance efficiency': {
    description: 'How fast it responds and how much it can handle for the resources it uses.',
    covers: ['time behaviour', 'resource utilisation', 'capacity'],
  },
  compatibility: {
    description: 'How well it shares an environment with other systems and exchanges information with them.',
    covers: ['co-existence', 'interoperability'],
  },
  'interaction capability': {
    description: 'How easily and effectively people can learn and use it.',
    covers: ['appropriateness recognisability', 'learnability', 'operability', 'user error protection', 'user engagement', 'inclusivity', 'user assistance', 'self-descriptiveness'],
    formerly: 'usability',
  },
  reliability: {
    description: 'Whether it keeps working as intended over time, and recovers when something goes wrong.',
    covers: ['faultlessness', 'availability', 'fault tolerance', 'recoverability'],
  },
  security: {
    description: 'Protection of information and data, so people and systems only get the access they are allowed.',
    covers: ['confidentiality', 'integrity', 'non-repudiation', 'accountability', 'authenticity', 'resistance'],
  },
  maintainability: {
    description: 'How easily it can be understood, changed, corrected and tested.',
    covers: ['modularity', 'reusability', 'analysability', 'modifiability', 'testability'],
  },
  flexibility: {
    description: 'How easily it can be adapted to new environments, scaled, installed or replaced.',
    covers: ['adaptability', 'scalability', 'installability', 'replaceability'],
    formerly: 'portability',
  },
  safety: {
    description: 'Avoiding states in which people, property or the environment are put at risk.',
    covers: ['operational constraint', 'risk identification', 'fail safe', 'hazard warning', 'safe integration'],
  },
};

export const SCHEMA: Schema = {
  // The two halves of running a project with a system in it: the building of
  // it, and what is being built. Everything else hangs off one or the other.
  // The project comes first: it is the one that has the product in it.
  categories: {
    project: {
      key: 'project',
      name: 'Project',
      lead: 'How the work is run: who is involved, what could go wrong, what there is to do and when it happens.',
    },
    product: {
      key: 'product',
      name: 'Product',
      lead: 'What is being built and why: who wants it, what it has to do, how it hangs together, and what proves it works.',
    },
  },

  artifacts: {
    // ── Project ──────────────────────────────────────────────
    // Each one is a page and a module of its own, and is not assumed to look
    // like the product half. Nothing here is a step in that half's chain: the
    // product artifacts form one because each really does come from the last,
    // which is not true of a risk and an activity. The one link across is a
    // party naming the stakeholder it is a case of, and that is a reference
    // rather than a derivation, so it stays out of the chain.
    party: {
      key: 'party',
      // Stored as parties — named people and organisations, as against the
      // classes of interest the product half calls stakeholders — and shown
      // with the familiar word beside it, since a stakeholder register is what
      // a reader is looking for.
      name: 'Party',
      plural: 'Parties',
      pageTitle: 'Stakeholder (party) analysis',
      short: 'Stakeholder (party)',
      category: 'project',
      module: 'parties.md',
      label: 'P',
      icon: 'party',
      attributes: {
        // A named individual, or an organisation acting as one. Both are
        // parties to the project; only one of them answers a phone.
        type: { type: 'enum', values: ['person', 'entity'], default: 'person', required: true },
        // What this one is to the project — sponsor, contractor, regulator.
        // Free text rather than a list: every project has a role the last one
        // had never heard of, and a register that cannot name it is a
        // register somebody keeps beside this one in a spreadsheet.
        role: { type: 'text' },
        // How this one is best reached. More than one where more than one is
        // true: a party answered by email and seen at the monthly meeting is
        // reached by both, and making it choose would make it lie. A line in
        // the communication plan starts from these, and may say otherwise.
        channel: {
          type: 'enum', many: true,
          values: ['teams', 'email', 'phone', 'whatsapp', 'meeting'],
        },
        // Where the party sits on the map: how much it cares, and how much
        // it can do about it. Each runs between its two extremes and nowhere
        // else, so each is a slider rather than a number to be typed — 42 out
        // of 100 is not an answer to how much somebody cares, and the ends
        // are what the question is really asking. Set by dragging the party
        // on the map, or the slider here; cleared to take it off the map
        // again, which is what the field's own cross does.
        interest: { type: 'number', scale: { min: 0, max: 100, ends: ['indifferent', 'invested'] } },
        power: { type: 'number', scale: { min: 0, max: 100, ends: ['no say', 'decisive'] } },
        registered: { type: 'date', required: true },
      },
      // Mendelow's grid: what to do about a party follows from how much it
      // cares and how much it can do about it.
      map: {
        title: 'Stakeholder map',
        x: 'interest',
        y: 'power',
        quadrants: {
          'low-low': 'Monitor',
          'high-low': 'Keep informed',
          'low-high': 'Keep satisfied',
          'high-high': 'Manage closely',
        },
      },
      // Who hears what, how, and how often. Regular or when it comes up —
      // "as needed" is a plan too, as long as somebody owns it.
      // Said in the order a register reads: what they are, what they are to
      // us, which class of interest they are a case of where they are one,
      // how they are reached, when they came in, and where they sit on the
      // map. Without this the page falls back to grouping by type, which
      // puts a party's role in among the numbers.
      page: ['type', 'role', 'represents', 'channel', 'registered', 'interest', 'power', 'Description'],
      plan: {
        title: 'Communication plan',
        columns: [
          { key: 'with', name: 'With', type: 'item' },
          { key: 'about', name: 'About', type: 'text' },
          { key: 'how', name: 'How', type: 'enum', follows: 'channel' },
          { key: 'when', name: 'When', type: 'enum', values: ['weekly', 'fortnightly', 'monthly', 'quarterly', 'at milestones', 'as needed'] },
        ],
      },
    },
    risk: {
      key: 'risk',
      name: 'Risk',
      plural: 'Risks',
      category: 'project',
      module: 'risks.md',
      label: 'R',
      icon: 'risk',
      pageTitle: 'Risk register',
      // A register is a list of things that have not happened, each with how
      // likely it is, what it would cost, and what is being done about it —
      // and, for the ones that do happen, what was done and what was learned.
      attributes: {
        registered: { type: 'date', required: true },
        // When it stops being a risk: the window it belongs to has passed, or
        // the thing it threatened is done. Empty while that is not in sight.
        expires: { type: 'date', description: 'When it stops being a risk — the window it belongs to closes, or the work it threatens is finished.' },
        // Both scales run from least to most, so a value's place in the list
        // is its score, and the two multiply into the level below.
        probability: {
          type: 'enum',
          values: ['improbable', 'remote', 'occasional', 'probable', 'frequent'],
          description: 'How likely it is to happen at all, on the five-point scale.',
        },
        impact: {
          type: 'enum',
          values: ['negligible', 'marginal', 'serious', 'critical', 'catastrophic'],
          description: 'What it costs if it does happen, on the five-point scale.',
        },
        // The matrix: the two scores multiplied, 1 to 25, banded four ways.
        // Multiplied rather than averaged, because something that happens
        // constantly and costs nothing is not a middling problem — and
        // writing a value here overrides it, for the risk that is worse than
        // its two numbers say.
        level: {
          type: 'enum',
          values: ['low', 'medium', 'high', 'extreme'],
          derive: { product: { of: ['probability', 'impact'], bands: [4, 9, 14] } },
          description: 'Likelihood times severity, banded. Set it by hand where the matrix does not do the risk justice.',
        },
        // Whether it stopped being a risk and became something that happened.
        // A switch, because that is the question — and the day it was thrown
        // is kept with it, since a register wants to know when. Off is the
        // ordinary case: a register is mostly things that have not occurred.
        realised: { type: 'date', toggle: true, description: 'Whether it happened, and the day it did.' },
      },
      // What is planned before, and what is written after. The two halves of
      // the second kind only appear once there is something to write in them.
      sections: [
        {
          title: 'Mitigation',
          description: 'How to prevent it, and how to make it less likely.',
          placeholder: 'how to prevent it, and how to lower the probability of occurrence',
        },
        {
          title: 'Contingency',
          description: 'What to do if it happens anyway: the plan held in reserve, and who carries it out.',
          placeholder: 'what to do if it happens anyway',
        },
        {
          title: 'Actions taken',
          when: { set: 'realised' },
          description: 'What was actually done about it when it happened — which is rarely exactly the contingency.',
          placeholder: 'what was done once it occurred',
        },
        {
          title: 'Findings',
          when: { set: 'realised' },
          description: 'What came of it, and what the project knows now that it did not before.',
          placeholder: 'what came of it, and what is known now',
        },
      ],
      page: ['registered', 'expires', 'probability', 'impact', 'level', 'Description', 'Mitigation', 'Contingency', 'realised', 'Actions taken', 'Findings'],
    },
    activity: {
      key: 'activity',
      name: 'Activity',
      plural: 'Activities',
      category: 'project',
      module: 'activities.md',
      label: 'A',
      icon: 'activity',
      // The work, broken down one level: the top level reads as the work
      // packages and what sits under one is the work in it. It stops there
      // because a plan that can nest for ever is a plan nobody can see — the
      // chart stops being a chart, and a progress figure rolled up through
      // five levels is a number with no one behind it.
      tree: { role: 'parent', name: 'Part of', depth: 2 },
      attributes: {
        start: { type: 'date' },
        finish: { type: 'date' },
        // How much of it is done, nought to a hundred. An activity with
        // others under it takes theirs, weighted by how long each one runs.
        // In fives: a finer figure than that is a guess dressed as a measurement.
        progress: { type: 'number', default: 0, scale: { min: 0, max: 100, step: 5, unit: '%' } },
        // What the work is meant to produce, a name each. On a work package
        // or on the work inside it, because both hand things over and which
        // level a thing comes out of is the author's to say.
        //
        // Deliberately not the milestone register and deliberately not linked
        // to it. Most of what an activity produces is a drawing, a report, a
        // signed-off panel — worth writing down beside the work, and not
        // worth an id, a due date and a line on a chart. The few that are get
        // made milestones, and say which activity they come out of from their
        // own side. Nothing here is checked against that: a name is a name.
        deliverables: {
          type: 'list',
          description: 'What this work is meant to produce, a name each. Not the milestone register — these carry no dates and nothing is tracked against them.',
        },
      },
      gantt: { title: 'Gantt chart', from: 'start', to: 'finish', progress: 'progress', within: true },
    },
    // A milestone is a date the project is judged by: a thing owed on a day,
    // asked about again and again, and a trend drawn from the answers. Not
    // every deliverable is one — an activity notes what it produces on its
    // own page, and a handful of those are worth tracking here.
    milestone: {
      key: 'milestone',
      name: 'Milestone',
      plural: 'Milestones',
      category: 'project',
      module: 'milestones.md',
      label: 'M',
      icon: 'milestone',
      attributes: {
        registered: { type: 'date', required: true },
        // The day it is owed. One date, held still: what was agreed, and what
        // a slip is a slip against. The forecasts below are the other
        // question — what it looks like from here, asked again each time
        // somebody asks — and a trend is the distance between the two.
        due: { type: 'date', description: 'The day it is owed. What was agreed, as against the forecasts, which are what it looks like from here.' },
        // Whether it has been handed over, and the day it was. The same
        // switch a realised risk carries: the question is yes or no, and the
        // day is the answer's small print.
        delivered: { type: 'date', toggle: true, description: 'Whether it has been handed over, and the day it was.' },
      },
      // The series the trend is drawn from. Each entry is a day and the day
      // then expected, which is the whole of what a milestone trend needs:
      // the first is what was promised, the last is what is believed now, and
      // the shape between them is the news.
      sections: [
        {
          title: 'Forecasts',
          log: true,
          entry: 'date',
          description: 'On each day it was asked, the day it was then expected. The first is the baseline.',
        },
      ],
      page: ['registered', 'due', 'produces', 'Description', 'delivered', 'Forecasts'],
      trend: { title: 'Milestone trend analysis', section: 'Forecasts', delivered: 'delivered' },
    },

    // ── Product ──────────────────────────────────────────────
    stakeholder: {
      key: 'stakeholder',
      name: 'Stakeholder',
      plural: 'Stakeholders',
      category: 'product',
      module: 'stakeholders.md',
      label: 'SH',
      icon: 'stakeholder',
      attributes: {
        type: {
          type: 'enum',
          values: ['primary', 'secondary'],
          default: 'primary',
          description: 'Primary: uses the system or is directly affected by it. Secondary: affected or involved, but not a direct user.',
        },
        // Which ones matter most. A separate question from primary or
        // secondary: a regulator is secondary and often decisive, and not
        // every primary user is one the project turns on. Off unless switched
        // on, and written to the file only when it is.
        key: {
          type: 'bool', star: true,
          description: 'A key stakeholder: one whose needs the project especially has to meet. Separate from primary or secondary — a secondary stakeholder such as a regulator can be key. Key stakeholders are starred wherever they are listed.',
        },
      },
    },
    need: {
      key: 'need',
      name: 'Need',
      plural: 'Needs',
      category: 'product',
      module: 'needs.md',
      label: 'N',
      icon: 'need',
      attributes: {
        status: { type: 'enum', values: ['draft', 'reviewed', 'approved', 'deprecated'], default: 'draft' },
        priority: { type: 'enum', values: ['must', 'should', 'could', 'wont'], default: 'should' },
        registered: { type: 'date', required: true },
        expires: { type: 'date' },
      },
    },
    concept: {
      key: 'concept',
      name: 'Concept',
      plural: 'Concepts',
      category: 'product',
      module: 'concepts.md',
      label: 'C',
      icon: 'concept',
      diagram: true,
      attributes: {
        // A concept's attributes, as in a UML class: shown in the middle
        // compartment of its box.
        attributes: { type: 'members' },
        // Whether the concept is something built in software or a piece of
        // hardware. Most of a domain is neither — a reach, a lock cycle — so
        // it is left empty unless it is one of the two.
        type: {
          type: 'enum', values: ['software', 'hardware'], tint: true,
          description: 'Whether this concept is built as software or is a piece of hardware. Leave it empty for a concept that is neither, such as a place or an event.',
        },
      },
    },
    requirement: {
      key: 'requirement',
      name: 'Requirement',
      plural: 'Requirements',
      category: 'product',
      module: 'requirements.md',
      label: 'R',
      icon: 'requirement',
      // What the system shall do, how well it shall do it, and what bounds the
      // solution — each numbered and listed on its own.
      kinds: [
        { key: 'functional', name: 'Functional requirement', plural: 'Functional requirements', short: 'Functional', label: 'FR' },
        { key: 'quality', name: 'Quality requirement', plural: 'Quality requirements', short: 'Quality', label: 'QR' },
        // A limit on the solution space, noted as it is: with no status or
        // priority, and not asked where it came from — though it may name a
        // need if it came from one.
        { key: 'constraint', name: 'Constraint', plural: 'Constraints', short: 'Constraints', label: 'CR', standalone: true },
      ],
      attributes: {
        quality: {
          type: 'enum',
          values: Object.keys(ISO_25010),
          when: { kinds: ['quality'] },
          onCards: false,
          guide: {
            title: 'ISO/IEC 25010 quality characteristics',
            intro: 'The product quality model of ISO/IEC 25010:2023. A quality requirement says how well the system does something rather than what it does; each characteristic is one kind of "how well".',
            values: ISO_25010,
          },
        },
        status: { type: 'enum', values: ['draft', 'reviewed', 'approved', 'deprecated'], default: 'draft', when: { kinds: ['functional', 'quality'] } },
        priority: { type: 'enum', values: ['must', 'should', 'could', 'wont'], default: 'should', when: { kinds: ['functional', 'quality'] } },
        registered: { type: 'date', required: true },
        expires: { type: 'date' },
      },
    },
    concern: {
      key: 'concern',
      name: 'Concern',
      plural: 'Concerns',
      category: 'product',
      module: 'concerns.md',
      label: 'AC',
      icon: 'concern',
      attributes: {
        cost: { type: 'enum', values: ['low', 'medium', 'high'] },
        risk: { type: 'enum', values: ['low', 'medium', 'high'] },
        // The mean of cost and risk unless set by hand: low and high make
        // medium, medium and high make high.
        priority: { type: 'enum', values: ['low', 'medium', 'high'], derive: { mean: ['cost', 'risk'] } },
        registered: { type: 'date', required: true },
      },
    },
    decision: {
      key: 'decision',
      name: 'Decision',
      plural: 'Decisions',
      category: 'product',
      module: 'decisions.md',
      label: 'AD',
      icon: 'decision',
      attributes: {
        status: { type: 'enum', values: ['proposed', 'accepted', 'rejected', 'superseded'], default: 'proposed' },
        registered: { type: 'date', required: true },
      },
      // The description is a decision story, one sentence in six parts: "In the
      // context, facing the concerns, we decided this and not that, to achieve
      // these criteria, accepting these drawbacks." The rationale says why,
      // and can carry a trade-off analysis.
      sections: [
        { title: 'Context', part: 'Description', lead: 'In the', placeholder: 'context' },
        { title: 'Concerns', part: 'Description', lead: 'facing', placeholder: 'concern(s)' },
        { title: 'Decision', part: 'Description', lead: 'we decided', placeholder: 'decision' },
        { title: 'Alternatives', part: 'Description', lead: 'and not', placeholder: 'alternatives not chosen' },
        { title: 'Criteria', part: 'Description', lead: 'to achieve', placeholder: 'criteria' },
        { title: 'Drawbacks', part: 'Description', lead: 'accepting', placeholder: 'drawbacks of the decision' },
        { title: 'Rationale', tradeoff: true },
        { title: 'Log', log: true },
      ],
      page: ['registered', 'Description', 'source', 'status', 'Rationale', 'Log'],
    },
    test: {
      key: 'test',
      name: 'Test',
      plural: 'Tests',
      category: 'product',
      module: 'tests.md',
      label: 'T',
      icon: 'test',
      // A test is written either way: see gherkin.ts.
      scenario: true,
      attributes: {
        // Which shape is the live one. Both are kept in the file, so switching
        // shows the other rather than rewriting this one into it.
        shape: { type: 'enum', values: ['text', 'gherkin'], hidden: true },
        result: {
          type: 'enum',
          values: ['unknown', 'pass', 'fail'],
          default: 'unknown',
        },
      },
    },
  },

  // Between artifacts: the traceability graph — which need belongs to which
  // stakeholder, and later which requirement meets which need.
  traceLinks: {
    stakeholder: {
      key: 'stakeholder',
      name: 'Stakeholder',
      inverse: 'Needs',
      from: ['need'],
      to: ['stakeholder'],
      cardinality: 'one',
      required: true,
      covers: false,
    },
    needs: {
      key: 'needs',
      name: 'Needs',
      inverse: 'Requirements',
      from: ['requirement'],
      to: ['need'],
      cardinality: 'many',
      required: true,
      covers: true,
    },
    verifies: {
      key: 'verifies',
      name: 'Verifies',
      inverse: 'Verified by',
      from: ['test'],
      to: ['requirement'],
      cardinality: 'many',
      required: true,
      covers: true,
    },
    requirements: {
      key: 'requirements',
      name: 'Requirements',
      inverse: 'Concerns',
      from: ['concern'],
      to: ['requirement'],
      cardinality: 'many',
      required: true,
      // Only the requirements that matter to the architecture raise a concern.
      covers: false,
    },
    // The two optional links, both in the project half. A milestone usually
    // comes out of an activity, and sometimes comes from nowhere in the
    // breakdown at all — a report the funder asks for is owed before
    // it is work. Neither covers anything in either direction, so an activity
    // that hands nothing over is not a gap, and neither is a stakeholder
    // nobody has put a name to.
    produces: {
      key: 'produces',
      name: 'From activity',
      inverse: 'Milestones',
      from: ['milestone'],
      to: ['activity'],
      cardinality: 'one',
      required: false,
      covers: false,
    },
    // A named party may be a case of one of the classes of interest the
    // product half calls stakeholders — the Harbourmaster is an Operator —
    // and may equally be neither: a landowner whose field the works cross is
    // a party to the project and no part of the product's picture of who it
    // is for. So it is offered and never asked for, and a stakeholder with no
    // party named against it is not a gap: a class of interest is real before
    // anybody has put a name to it.
    represents: {
      key: 'represents',
      name: 'Instance of',
      inverse: 'Parties',
      from: ['party'],
      to: ['stakeholder'],
      cardinality: 'one',
      required: false,
      covers: false,
      // A case of, not a step from: nothing about the stakeholder was worked
      // out from the party, so traceability does not read it as a link in
      // the chain and the register stays out of the coverage columns.
      chain: false,
    },
    source: {
      key: 'source',
      name: 'Source',
      inverse: 'Addressed by',
      from: ['decision'],
      to: ['concern'],
      cardinality: 'many',
      required: true,
      // A concern no decision addresses is an open architecture question.
      covers: true,
    },
  },

  // The root of the traceability chain: the view can be narrowed to one
  // stakeholder and everything that flows from them.
  traceability: {
    scope: 'stakeholder',
  },

  // Within one artifact: the model that artifact describes, drawn on its
  // diagram. Nothing here says where anything came from.
  relations: {
    'is-a-kind-of': {
      key: 'is-a-kind-of',
      name: 'Is a kind of',
      description: 'The source is a more specific kind of the target. An upper reach is a kind of reach.',
      inverse: 'Specialised by',
      on: 'concept',
      cardinality: 'many',
      notation: 'generalization',
    },
    'is-related': {
      key: 'is-related',
      name: 'Is related',
      description: 'The two are associated, with neither part of the other. Reads the same both ways.',
      symmetric: true,
      on: 'concept',
      cardinality: 'many',
      notation: 'association',
    },
    'consists-of': {
      key: 'consists-of',
      name: 'Consists of',
      description: 'The target is a part of the source. A pound lock consists of gates.',
      inverse: 'Part of',
      on: 'concept',
      cardinality: 'many',
      notation: 'aggregation',
    },
    synonym: {
      key: 'synonym',
      name: 'Synonym',
      description: 'Two names for the same thing. The arrow points at the more commonly used one.',
      symmetric: true,
      on: 'concept',
      cardinality: 'many',
      notation: 'dependency',
    },
  },
};

/** Whether a trace link accepts a source of this artifact. */
export function acceptsFrom(link: TraceLinkDef, artifact: string): boolean {
  return link.from.includes(artifact);
}

/** Whether a trace link accepts a target of this artifact. */
export function acceptsTo(link: TraceLinkDef, artifact: string): boolean {
  return link.to.includes(artifact);
}

/** Relations never cross artifacts, so one test covers both ends. */
export function relatesOn(relation: RelationDef, artifact: string): boolean {
  return relation.on === artifact;
}
