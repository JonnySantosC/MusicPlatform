// The installer's own lockfile, cut from the project's: the two libraries the
// server needs and everything under them, at exactly the versions that were
// tested, each checked against its recorded hash by "npm ci".

/** Where "name" is found from the package at "from", as Node looks for it. */
function find(packages, from, name) {
  for (let base = from; ; ) {
    const path = `${base ? `${base}/` : ""}node_modules/${name}`;
    if (packages[path]) return path;
    if (!base) return null;
    const up = base.lastIndexOf("node_modules/");
    base = up > 0 ? base.slice(0, up - 1) : "";
  }
}

export function cutLockfile(lock, libraries, { name, version }) {
  const all = lock.packages;
  const kept = {};
  const visit = (from, wanted, required) => {
    const path = find(all, from, wanted);
    if (!path) {
      if (required) throw new Error(`${wanted} is missing from package-lock.json: run "npm install" first`);
      return;
    }
    if (kept[path]) return;
    // Marks about how the project uses it, which would have npm leave it out here.
    const entry = { ...all[path] };
    delete entry.dev;
    delete entry.devOptional;
    delete entry.peer;
    kept[path] = entry;
    for (const dep of Object.keys(entry.dependencies ?? {})) visit(path, dep, true);
    for (const dep of Object.keys(entry.optionalDependencies ?? {})) visit(path, dep, false);
    for (const dep of Object.keys(entry.peerDependencies ?? {})) {
      visit(path, dep, !entry.peerDependenciesMeta?.[dep]?.optional);
    }
  };
  for (const library of libraries) visit("", library, true);

  const dependencies = Object.fromEntries(libraries.map((library) => [library, kept[`node_modules/${library}`].version]));
  const manifest = { name, version, private: true, type: "module", dependencies };
  return {
    manifest,
    lockfile: {
      name,
      version,
      lockfileVersion: 3,
      requires: true,
      packages: { "": { name, version, dependencies }, ...kept },
    },
  };
}
