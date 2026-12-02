/** The parts of the File System Access API that TypeScript's DOM library does
 *  not carry yet. Declared rather than cast, so a wrong call is still a
 *  compile error — and kept in one file so that when the lib catches up there
 *  is one thing to delete. */

interface FileSystemDirectoryHandle {
  /** Async iteration over a directory's entries, which the lib has for
   *  `FileSystemDirectoryHandle` in the spec but not in its types. */
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
  keys(): AsyncIterableIterator<string>;
  values(): AsyncIterableIterator<FileSystemHandle>;
}

/** Whether the page may still read or write what it was granted. A handle
 *  taken out of IndexedDB in a later visit has to be asked again. */
type FileSystemPermissionState = 'granted' | 'denied' | 'prompt';

interface FileSystemHandle {
  queryPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<FileSystemPermissionState>;
  requestPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<FileSystemPermissionState>;
}

interface Window {
  showDirectoryPicker(options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: FileSystemHandle | 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
  }): Promise<FileSystemDirectoryHandle>;
}
