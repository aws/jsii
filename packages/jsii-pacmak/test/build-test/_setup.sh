# Shared setup for the build tests. Source this from a build test script.
#
# Provides:
#   pacmak       path to the jsii-pacmak binary
#   fixturesdir  directory containing the jsii-calc fixture packages
#   packagedirs  the fixture packages, toposorted like a monorepo manager would order them
#   outdir       a temporary directory owned by this test, removed on exit
#   OPTS         options to pass to every jsii-pacmak invocation
set -euo pipefail

testdir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
pacmak=${testdir}/../../bin/jsii-pacmak
fixturesdir=$(cd "${testdir}/../../.." && pwd)
packagedirs="\
    ${fixturesdir}/@scope/jsii-calc-base-of-base \
    ${fixturesdir}/@scope/jsii-calc-base \
    ${fixturesdir}/@scope/jsii-calc-lib \
    ${fixturesdir}/jsii-calc \
    "

outdir=$(mktemp -d)
final_cleanup() {
    rm -rf "${outdir}"
}
trap final_cleanup EXIT

# Prepare Python venv to avoid depending on system stuff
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

venv="${outdir}/.env"
${PYTHON} -m venv "${venv}"
if [ -f "${venv}/bin/activate" ]; then
    . "${venv}/bin/activate"
else
    # Hello Windows!
    . "${venv}/Scripts/activate"
fi

# Note the venv is not used by the jsii-pacmak commands
${PYTHON} -m pip install --upgrade "pip>=23.3.1" "setuptools>=68.0.0" "wheel>=0.41.3" "twine~=4.0"

# Provision a specific NuGet package cache
OPTS="--dotnet-nuget-global-packages-folder=${outdir}/.nuget/packages"

# The build tests run in parallel and share the Maven local repository, so let Maven lock it
export MAVEN_ARGS="${MAVEN_ARGS:-} -Daether.syncContext.named.factory=file-lock -Daether.syncContext.named.nameMapper=file-gav"
