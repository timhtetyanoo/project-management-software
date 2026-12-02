/** Everything the engine does to a disk, which is less than you would think:
 *  read a file, write a file, take a file away.
 *
 *  Nothing lists a directory. Every path the engine touches it already knows
 *  the name of, because the definitions say what a workspace holds — one
 *  module per artifact, one layout and one view file per diagram, and the
 *  workspace's own file. Browsing for a folder is the host's business, and so
 *  is remembering which folders have been opened.
 *
 *  Asynchronous because one of the implementations has no choice. A page
 *  reaching a real folder — through a directory handle the person granted it
 *  — does so through promises, and an interface that could not accept that
 *  implementation would be a seam leading nowhere.
 *
 *  Paths are relative to the workspace and separated by `/`. The engine has no
 *  opinion about where the workspace is, or what a path looks like on the
 *  machine holding it; that belongs to whoever supplies the implementation. */
export interface Files {
  /** What to call the place these files are, for showing a person. Never used
   *  to find anything. */
  readonly root: string;
  /** The file's text, or null where there is no such file. Absence is not an
   *  error: an artifact with nothing in it has no module yet. */
  read(path: string): Promise<string | null>;
  /** Write it, making whatever folders it sits in. */
  write(path: string, text: string): Promise<void>;
  /** Take it away if it is there, and do nothing if it is not. */
  remove(path: string): Promise<void>;
}
