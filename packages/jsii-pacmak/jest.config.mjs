import { overriddenConfig } from '../../jest.config.mjs';

// The code generators use jsii-rosetta, which loads TypeScript 7 as ES modules. Jest can only require ES modules
// from Node.js 24.9, so the tests of the code generators are skipped before that. They run on newer Node.js versions.
const [major, minor] = process.versions.node.split('.').map(Number);
const jestCanRequireEsm = major > 24 || (major === 24 && minor >= 9);

const CODE_GENERATOR_TESTS = [
  '<rootDir>/test/generated-code/',
  '<rootDir>/test/targets/go.test.js',
  '<rootDir>/test/targets/version-utils.test.js',
  '<rootDir>/test/targets/dotnet/dotnettyperesolver.test.js',
  '<rootDir>/test/targets/dotnet/runtime-type-checking.test.js',
  '<rootDir>/test/targets/python/setup-py.test.js',
];

export default overriddenConfig({
  coveragePathIgnorePatterns: ['/node_modules/', '<rootDir>/test'],
  watchPathIgnorePatterns: ['.*\\.tsx?$'],
  ...(jestCanRequireEsm
    ? {}
    : {
        testPathIgnorePatterns: ['/node_modules/', ...CODE_GENERATOR_TESTS],
        // Without the tests of the code generators, most of the code is not run.
        coverageThreshold: { global: { branches: 0, statements: 0 } },
      }),
});
