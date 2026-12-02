/** Where the page gets its workspace from.
 *
 *  Two answers, and the screens know neither of them. Run from the local
 *  server, the page asks it over HTTP and the files are reached by the process
 *  that served the page. Run as a static site, the page holds a folder it was
 *  granted and runs the engine itself. Everything above this line is the same
 *  either way, which is the point: the tool is one tool, hosted two ways.
 *
 *  The shape is the server's own API, because that is the one that already
 *  existed and it is a reasonable shape: read the workspace, ask whether it has
 *  changed, apply an edit, and list folders to open another. */
export interface Backend {
  /** The whole workspace as the screens want it, with the change count it was
   *  read at. */
  workspace(): Promise<any>;
  /** Whether anything has changed since that count. May wait for an answer. */
  changes(since: number): Promise<{ changed: boolean }>;
  /** Apply one edit and give back the workspace as it now stands, with what is
   *  needed to take the edit back. */
  edit(op: unknown): Promise<any>;
  /** Folders to open a workspace from, or null where opening another one is
   *  not something this host does by browsing. */
  browse(path?: string): Promise<any> | null;
}

/** Talking to the local server, which is holding the files. */
export const overHttp: Backend = {
  async workspace() {
    return (await fetch('/api/workspace')).json();
  },
  async changes(since) {
    return (await fetch(`/api/changes?since=${since}`)).json();
  },
  async edit(op) {
    return (await fetch('/api/edit', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(op),
    })).json();
  },
  browse(path) {
    return fetch(`/api/browse?path=${encodeURIComponent(path ?? '')}`).then((r) => r.json());
  },
};
