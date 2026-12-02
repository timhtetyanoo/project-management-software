import { writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { loadWorkspace, WorkspaceError } from './core/index.ts';
import { filesAt } from './host/index.ts';
import { APP_KEY } from './core/app.ts';
import { workbookName, workbookOf } from './export.ts';

const [command = 'check', path = './demo', into] = process.argv.slice(2);

if (command !== 'check' && command !== 'export') {
  console.error(`Unknown command "${command}". Try: ${APP_KEY} check [path], or ${APP_KEY} export [path] [file]`);
  process.exit(2);
}

if (command === 'export') {
  try {
    const workspace = await loadWorkspace(filesAt(path));
    const file = into ? resolve(into) : join(resolve(path), workbookName(workspace));
    writeFileSync(file, await workbookOf(workspace));
    console.log(`${workspace.name} — ${workspace.items.length} items to ${relative(process.cwd(), file) || file}`);
    process.exit(0);
  } catch (err) {
    console.error(err instanceof WorkspaceError ? err.message : err);
    process.exit(2);
  }
}

try {
  const workspace = await loadWorkspace(filesAt(path));
  const errors = workspace.diagnostics.filter((d) => d.severity === 'error');
  const warnings = workspace.diagnostics.filter((d) => d.severity === 'warning');
  const where = relative(process.cwd(), resolve(path)) || '.';

  console.log(`${workspace.name} — ${workspace.items.length} items in ${where}`);

  for (const d of [...errors, ...warnings]) {
    const at = [d.module, d.line].filter(Boolean).join(':');
    console.log(`  ${d.severity === 'error' ? 'error' : 'warn '}  ${at ? at + '  ' : ''}${d.message}`);
  }

  if (workspace.diagnostics.length === 0) console.log('  no problems found');
  process.exit(errors.length > 0 ? 1 : 0);
} catch (err) {
  console.error(err instanceof WorkspaceError ? err.message : err);
  process.exit(2);
}
