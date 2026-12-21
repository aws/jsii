#!/bin/bash
# Build only the JavaScript packages
set -euo pipefail
projects=$(yarn workspaces list --json | node -e '
  const lines = require("fs").readFileSync(0, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const js = lines.filter(({ location, name }) => {
    if (!name || name.startsWith("@fixtures/")) return false;
    const pkg = require(require("path").resolve(location, "package.json"));
    return !pkg.private;
  });
  console.log(js.map(({ name }) => name).join(","));
')
node_modules/.bin/nx run-many -t build --projects="${projects}"
node_modules/.bin/nx run-many -t test --projects="${projects}"
