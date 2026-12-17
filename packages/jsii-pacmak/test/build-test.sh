#!/bin/bash
# Test various build modes for jsii-pacmak (these are all ways in which users can
# decide to run jsii-pacmak). Each test in build-test/ is independent, so they run
# in parallel. Each test's output is printed once it finishes.
set -euo pipefail
cd "$(dirname "$0")/build-test"

workdir=$(mktemp -d)
trap 'rm -rf "${workdir}"' EXIT

# Prepare a Python venv shared by all tests, to avoid depending on system stuff
case "${OSTYPE}" in
"msys" | "cygwin" | "win32")
    # On Windows, there is usually no python3.exe (the GitHub action workers will have a python3
    # shim, but using this actually results in a WinError with Python 3.7 and 3.8 where venv will
    # fail to copy the python binary if it's not invoked as python.exe). More on this particular
    # issue can be read here: https://bugs.python.org/issue43749
    PYTHON='python'
    ;;
*)
    PYTHON='python3'
    ;;
esac

export BUILD_TEST_VENV="${workdir}/.env"
${PYTHON} -m venv "${BUILD_TEST_VENV}"
if [ -f "${BUILD_TEST_VENV}/bin/python" ]; then
    venv_python="${BUILD_TEST_VENV}/bin/python"
else
    # Hello Windows!
    venv_python="${BUILD_TEST_VENV}/Scripts/python"
fi
# Note the venv is not used by the jsii-pacmak commands
"${venv_python}" -m pip install --upgrade "pip>=23.3.1" "setuptools>=68.0.0" "wheel>=0.41.3" "twine~=4.0"

pids=()
names=()
for test in *.sh; do
    [[ "${test}" == _* ]] && continue
    bash "${test}" > "${workdir}/${test}.log" 2>&1 &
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
    cat "${workdir}/${name}.log"
    echo "::endgroup::"
done

if [ ${#failed[@]} -gt 0 ]; then
    echo "Failed build tests: ${failed[*]}"
    exit 1
fi
