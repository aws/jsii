#!/bin/bash
# Single target, recursive build to a relative --outdir
source "$(dirname "$0")/_setup.sh"

echo "Testing SINGLE TARGET, RECURSIVE build."
(
    cd "${outdir}"
    ${pacmak} ${OPTS} -v -o dist --recurse "${fixturesdir}/jsii-calc"
)
for tgt in dotnet go java python; do
    # Ensure the target artifacts have been created as expected...
    if [ ! -d "${outdir}/dist/${tgt}" ]; then
        echo "Assertion Failure: Expected a ${tgt} directory to exist in ${outdir}, but none found..."
        exit 1
    fi
done
