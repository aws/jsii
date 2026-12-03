// See: https://github.com/aws/jsii/issues/3555
//
// A class may leave out optional properties of the interfaces it implements.
// Type checkers such as mypy treat interfaces as protocols, so the Python class
// still needs those properties.

/** A behavioral interface with optional properties. */
export interface IMetric {
  /** The name. */
  readonly name: string;

  /** Warnings, if any. */
  readonly warnings?: string[];

  /** A mutable optional property. */
  label?: string;
}

/** Adds another optional property. */
export interface IUnitMetric extends IMetric {
  /** The unit, if any. */
  readonly unit?: string;
}

/** Declares none of the optional properties. */
export class Metric implements IUnitMetric {
  public readonly name = 'metric';
}

/** Inherits the properties from its base class. */
export class DerivedMetric extends Metric {}

/** Declares one of the optional properties itself. */
export class LabeledMetric implements IMetric {
  public readonly name = 'labeled';
  public label?: string = 'label';
}

export class Consumer {
  public static names(metrics: IMetric[]): string {
    return metrics.map((m) => m.name).join(',');
  }

  private constructor() {}
}
