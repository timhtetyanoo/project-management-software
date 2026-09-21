import { relative, resolve } from 'node:path';
import { loadProject, SchemaError } from './core/index.ts';
import { APP_KEY } from './core/app.ts';

const [command = 'check', path = './demo'] = process.argv.slice(2);

if (command !== 'check') {
  console.error(`Unknown command "${command}". Try: ${APP_KEY} check [path]`);
  process.exit(2);
}

try {
  const project = loadProject(path);
  const errors = project.diagnostics.filter((d) => d.severity === 'error');
  const warnings = project.diagnostics.filter((d) => d.severity === 'warning');
  const where = relative(process.cwd(), resolve(path)) || '.';

  console.log(`${project.schema.project.name} — ${project.items.length} items in ${where}`);

  for (const d of [...errors, ...warnings]) {
    const at = [d.module, d.line].filter(Boolean).join(':');
    console.log(`  ${d.severity === 'error' ? 'error' : 'warn '}  ${at ? at + '  ' : ''}${d.message}`);
  }

  if (project.diagnostics.length === 0) console.log('  no problems found');
  process.exit(errors.length > 0 ? 1 : 0);
} catch (err) {
  console.error(err instanceof SchemaError ? err.message : err);
  process.exit(2);
}
