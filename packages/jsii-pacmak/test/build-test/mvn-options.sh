#!/bin/bash
# Custom mvn parameters
source "$(dirname "$0")/_setup.sh"

echo "Testing custom mvn parameters."
${pacmak} ${OPTS} -v -o "${outdir}/dist" --recurse --mvn-builder=singlethreaded --mvn-threads=4 "${fixturesdir}/jsii-calc"
