#!/bin/bash
# Builds into each package's own outdir (jsii.outdir in package.json), the way a
# monorepo build would. These modes share the fixtures' dist directories, so they
# run one after another.
source "$(dirname "$0")/_setup.sh"

clean_dists() {
    for dir in $packagedirs; do rm -rf "$dir/dist"; done
}

# Multiple targets, build one-by-one into own directory
clean_dists
echo "Testing ONE-BY-ONE build."
for dir in $packagedirs; do
    ${pacmak} ${OPTS} -v "$dir"
done

# Multiple targets, build all at once into own directory
clean_dists
echo "Testing ALL-AT-ONCE build."
${pacmak} ${OPTS} -v --no-parallel $packagedirs
