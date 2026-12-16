#!/usr/bin/env npx ts-node

/**
 * Run tests with typeguard 2.13.3 installed.
 *
 * Skipped when JSII_TEST_LATEST_TYPEGUARD_ONLY is set.
 */

import { join } from 'path';
import { venv, runCommand } from './_constants';

if (process.env.JSII_TEST_LATEST_TYPEGUARD_ONLY) {
  console.log(
    'Skipping typeguard 2.x test: JSII_TEST_LATEST_TYPEGUARD_ONLY is set',
  );
  process.exit(0);
}

const python = join(venv.bin, 'python');

runCommand(python, ['-m', 'pip', 'install', 'typeguard==2.13.3']);
runCommand(join(venv.bin, 'py.test'), ['-v', '--mypy']);
