#!/bin/bash
# Test various build modes for jsii-pacmak (these are all ways in which users can
# decide to run jsii-pacmak). Each test in build-test/ is independent, so they run
# in parallel. Each test's output is printed once it finishes.
set -euo pipefail
cd "$(dirname "$0")/build-test"

logdir=$(mktemp -d)
trap 'rm -rf "${logdir}"' EXIT

pids=()
names=()
for test in *.sh; do
    [[ "${test}" == _* ]] && continue
    bash "${test}" > "${logdir}/${test}.log" 2>&1 &
    pids+=($!)
    names+=("${test}")
done

failed=()
for i in "${!pids[@]}"; do
    name=${names[$i]}
    if wait "${pids[$i]}"; then
        status=passed
    else
        status=FAILED
        failed+=("${name}")
    fi
    echo "::group::build-test/${name} ${status}"
    cat "${logdir}/${name}.log"
    echo "::endgroup::"
done

if [ ${#failed[@]} -gt 0 ]; then
    echo "Failed build tests: ${failed[*]}"
    exit 1
fi
