import type { RelationDef, Schema, TraceLinkDef } from './types.ts';

/** The one format every project follows: which artifacts exist, what their
 *  items hold, and how they link. It is the tool's, not a project's — every
 *  project has these artifacts and no others, so a project's files say only
 *  what is in it.
 *
 *  Declared as data, and read that way: the checks, the files and the screens
 *  all take their rules from here and never name an artifact themselves, so a
 *  new artifact or relation is an edit to this file and nothing else. */
export const SCHEMA: Schema = {
  artifacts: {
    stakeholder: {
      key: 'stakeholder',
      name: 'Stakeholder',
      plural: 'Stakeholders',
      module: 'stakeholders.md',
      label: 'SH',
      icon: 'stakeholder',
      diagram: false,
      attributes: {
        type: {
          type: 'enum',
          values: ['primary', 'secondary'],
          default: 'primary',
          description: 'Primary: uses the system or is directly affected by it. Secondary: affected or involved, but not a direct user.',
        },
      },
    },
    need: {
      key: 'need',
      name: 'Need',
      plural: 'Needs',
      module: 'needs.md',
      label: 'N',
      icon: 'need',
      diagram: false,
      attributes: {
        status: { type: 'enum', values: ['draft', 'reviewed', 'approved', 'deprecated'], default: 'draft' },
        priority: { type: 'enum', values: ['must', 'should', 'could', 'wont'], default: 'should' },
        registered: { type: 'date' },
        expires: { type: 'date' },
      },
    },
    concept: {
      key: 'concept',
      name: 'Concept',
      plural: 'Concepts',
      module: 'concepts.md',
      label: 'C',
      icon: 'concept',
      diagram: true,
      attributes: {
        // A concept's attributes, as in a UML class: shown in the middle
        // compartment of its box.
        attributes: { type: 'members' },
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
    },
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
