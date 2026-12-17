#!/bin/bash
# Custom pack command
source "$(dirname "$0")/_setup.sh"

echo "Testing custom pack command."
${pacmak} ${OPTS} -v -o "${outdir}/dist" --pack-command='npm pack' "${fixturesdir}/@scope/jsii-calc-base-of-base"
