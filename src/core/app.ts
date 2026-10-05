/** The tool's own name, which nothing else in the engine should spell out.
 *  `docs/000-brainstorm.md` D7 deferred this and asked for it to live in one
 *  constant; this is that constant. `KEY` is the short form used for the CLI,
 *  the per-workspace directory and anything else that wants a token. */
export const APP_KEY = 'pma';
export const APP_NAME = 'Project Management Artifacts';
/** The directory a workspace keeps its schema and layouts in. */
export const APP_DIR = `.${APP_KEY}`;
