# Shared setup for the build tests. Source this from a build test script.
# Expects build-test.sh to have set up the Python venv in BUILD_TEST_VENV.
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

if [ -f "${BUILD_TEST_VENV}/bin/activate" ]; then
    . "${BUILD_TEST_VENV}/bin/activate"
else
    # Hello Windows!
    . "${BUILD_TEST_VENV}/Scripts/activate"
fi

# Provision a specific NuGet package cache
OPTS="--dotnet-nuget-global-packages-folder=${outdir}/.nuget/packages"

# The build tests run in parallel and share the Maven local repository, so let Maven lock it
export MAVEN_ARGS="${MAVEN_ARGS:-} -Daether.syncContext.named.factory=file-lock -Daether.syncContext.named.nameMapper=file-gav"
