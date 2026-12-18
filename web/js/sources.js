/* Platform layer: loading JSON files and folders on web / Electron (Linux) / Capacitor (Android). */
(function () {
  const native = window.quizzyNative; // Electron preload
  const cap = window.Capacitor;
  const isAndroid = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const folderPlugin = isAndroid && cap.Plugins ? cap.Plugins.FolderPicker : null;
  const platform = native ? 'electron' : isAndroid ? 'android' : 'web';

  const isJson = name => /\.json$/i.test(name);

  function pickWithInput({ multiple = true, directory = false } = {}) {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = multiple;
      // Android WebView maps "accept" to MIME types and hides .json files, so leave it off there.
      if (!isAndroid && !directory) input.accept = '.json,application/json';
      if (directory) input.webkitdirectory = true;
      input.style.display = 'none';
      document.body.appendChild(input);
      input.addEventListener('change', async () => {
        try {
          const files = [...input.files].filter(f => directory ? isJson(f.name) : true);
          // In folder mode only take top-level files (webkitRelativePath = "folder/file.json")
          const top = directory ? files.filter(f => (f.webkitRelativePath || '').split('/').length <= 2) : files;
          const out = await Promise.all(top.map(async f => ({ name: f.name, text: await f.text() })));
          const folderName = directory && files[0] ? (files[0].webkitRelativePath || '').split('/')[0] : '';
          resolve({ files: out, folderName });
        } catch (e) { reject(e); } finally { input.remove(); }
      });
      input.addEventListener('cancel', () => { input.remove(); resolve(null); });
      input.click();
    });
  }

  async function readHandle(handle) {
    const files = [];
    for await (const entry of handle.values()) {
      if (entry.kind === 'file' && isJson(entry.name)) {
        const f = await entry.getFile();
        files.push({ name: entry.name, text: await f.text() });
      }
    }
    return files;
  }

  const Sources = {
    platform,

    /** Returns [{name, text}] or null if cancelled. */
    async pickFiles() {
      const r = await pickWithInput({ multiple: true });
      return r ? r.files : null;
    },

    /** Returns { folder: {kind, name, ref}, files } or null if cancelled. */
    async pickFolder() {
      if (native) {
        const r = await native.pickFolder();
        if (!r) return null;
        return { folder: { kind: 'electron', name: r.name, ref: r.path }, files: await native.readJsonDir(r.path) };
      }
      if (folderPlugin) {
        const r = await folderPlugin.pick().catch(e => { if (/cancel/i.test(e.message)) return null; throw e; });
        if (!r) return null;
        const { files } = await folderPlugin.readJsonFiles({ uri: r.uri });
        return { folder: { kind: 'android', name: r.name || 'Folder', ref: r.uri }, files };
      }
      if (window.showDirectoryPicker) {
        let handle;
        try { handle = await window.showDirectoryPicker({ id: 'quizzy', mode: 'read' }); }
        catch (e) { if (e.name === 'AbortError') return null; throw e; }
        return { folder: { kind: 'fsa', name: handle.name, ref: handle }, files: await readHandle(handle) };
      }
      // Fallback (Firefox etc.): one-off snapshot of the folder's files
      const r = await pickWithInput({ directory: true });
      if (!r) return null;
      return { folder: { kind: 'snapshot', name: r.folderName || 'Folder', ref: null }, files: r.files };
    },

    /** Can this folder be re-read without the user picking it again? */
    canRescan(folder) { return folder.kind !== 'snapshot'; },

    /**
     * Re-read a remembered folder. `interactive` = called from a click, so we may show
     * permission prompts. Throws an Error with .needsPermission when the user must click first.
     */
    async readFolder(folder, interactive) {
      switch (folder.kind) {
        case 'electron': return native.readJsonDir(folder.ref);
        case 'android': return (await folderPlugin.readJsonFiles({ uri: folder.ref })).files;
        case 'fsa': {
          let perm = await folder.ref.queryPermission({ mode: 'read' });
          if (perm !== 'granted' && interactive) perm = await folder.ref.requestPermission({ mode: 'read' });
          if (perm !== 'granted') {
            const err = new Error('Click "Reload" to allow access to this folder again.');
            err.needsPermission = true;
            throw err;
          }
          return readHandle(folder.ref);
        }
        case 'snapshot': {
          if (!interactive) return null;
          const r = await pickWithInput({ directory: true });
          return r ? r.files : null;
        }
      }
      return null;
    },
  };

  window.Sources = Sources;
})();
