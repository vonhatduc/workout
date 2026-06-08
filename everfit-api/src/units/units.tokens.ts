/**
 * DI token for the weight-unit registry. Injecting the registry (rather than
 * importing the const directly) keeps it swappable — tests and alternate
 * deployments can provide a different registry without touching UnitsService.
 */
export const UNIT_REGISTRY = Symbol('UNIT_REGISTRY');
