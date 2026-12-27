import { describe, expect, it } from 'vitest';

import type { GherkinDocument, Pickle } from '@cucumber/messages';

import { buildCase, collapseAttempts, type AttemptSnapshot } from '../../src/formatter/case-builder.js';
import { GherkinIndex } from '../../src/formatter/gherkin-index.js';

function attempt(overrides: Partial<AttemptSnapshot> = {}): AttemptSnapshot {
  return {
    status: 'passed',
    duration: 1000,
    steps: [],
    manualSteps: [],
    labels: [],
    links: [],
    tags: [],
    properties: {},
    attachments: [],
    ...overrides,
  };
}

describe('collapseAttempts', () => {
  it('throws for an empty attempts array', () => {
    expect(() => collapseAttempts([])).toThrow(/at least one attempt/);
  });

  it('a single passing attempt has retryCount 0 and is not flaky', () => {
    const result = collapseAttempts([attempt({ status: 'passed' })]);
    expect(result.status).toBe('passed');
    expect(result.retryCount).toBe(0);
    expect(result.isFlaky).toBe(false);
  });

  it('a single failing attempt keeps its error', () => {
    const result = collapseAttempts([attempt({ status: 'failed', error: 'boom' })]);
    expect(result.status).toBe('failed');
    expect(result.error).toBe('boom');
  });

  it('sums duration across every attempt, not just the final one', () => {
    const result = collapseAttempts([attempt({ duration: 100 }), attempt({ duration: 200 }), attempt({ duration: 300 })]);
    expect(result.duration).toBe(600);
  });

  it('marks flaky when an earlier attempt failed but the final one passed', () => {
    const result = collapseAttempts([attempt({ status: 'failed' }), attempt({ status: 'passed' })]);
    expect(result.status).toBe('passed');
    expect(result.retryCount).toBe(1);
    expect(result.isFlaky).toBe(true);
  });

  it('does NOT mark flaky when every attempt (including the final one) failed', () => {
    const result = collapseAttempts([attempt({ status: 'failed' }), attempt({ status: 'failed' })]);
    expect(result.status).toBe('failed');
    expect(result.isFlaky).toBe(false);
  });

  it('clears error when the final attempt passed, even if an earlier attempt had one', () => {
    const result = collapseAttempts([attempt({ status: 'failed', error: 'first try boom' }), attempt({ status: 'passed' })]);
    expect(result.error).toBeUndefined();
  });

  it('discards all but the FINAL attempt\'s steps — an abandoned attempt never contributes steps', () => {
    const result = collapseAttempts([
      attempt({ steps: [{ name: 'first-attempt-step', status: 'failed', duration: 1 }] }),
      attempt({ status: 'passed', steps: [{ name: 'second-attempt-step', status: 'passed', duration: 1 }] }),
    ]);
    expect(result.steps).toHaveLength(1);
    expect(result.steps![0]!.name).toBe('second-attempt-step');
  });

  it('appends manual steps after real steps, offsetting parentIndex by the real-steps count', () => {
    const result = collapseAttempts([
      attempt({
        steps: [{ name: 'real step', status: 'passed', duration: 1 }],
        manualSteps: [
          { name: 'manual root', status: 'passed', startedAt: 0, durationMs: 5 },
          { name: 'manual child', status: 'passed', startedAt: 1, durationMs: 2, parentIndex: 0 },
        ],
      }),
    ]);
    expect(result.steps).toHaveLength(3);
    expect(result.steps![1]).toMatchObject({ name: 'manual root', duration: 5_000_000 });
    // parentIndex 0 (relative to the manual-steps array) shifted by realSteps.length (1) -> 1
    expect(result.steps![2]).toMatchObject({ name: 'manual child', parentIndex: 1 });
  });

  it('returns undefined steps when there are neither real nor manual steps', () => {
    const result = collapseAttempts([attempt({ steps: [], manualSteps: [] })]);
    expect(result.steps).toBeUndefined();
  });
});

describe('fullTitle of a Scenario Outline row', () => {
  const table = (name: string, ...rows: string[]) => ({
    name,
    tableHeader: { cells: [{ value: 'method' }] },
    tableBody: rows.map((id) => ({ id, cells: [{ value: id }] })),
  });

  /** The full title sent for one pickle of the scenario `name` in the feature Cart. */
  function fullTitleOf(name: string, pickleName: string, rowId: string | undefined, examples: unknown[], rule?: string) {
    const scenario = { scenario: { id: 's', name, steps: [], examples } };
    const gherkin = new GherkinIndex();
    gherkin.add({
      uri: 'cart.feature',
      feature: { name: 'Cart', children: rule ? [{ rule: { name: rule, children: [scenario] } }] : [scenario] },
    } as unknown as GherkinDocument);
    const pickle = { name: pickleName, tags: [], astNodeIds: rowId ? ['s', rowId] : ['s'], location: { line: 9 } };
    const built = buildCase('cart.feature', pickle as unknown as Pickle, collapseAttempts([attempt()]), gherkin);
    expect(built.case.name).toBe(pickleName);
    expect(built.case.id).toBe(`cart.feature:9#${pickleName}`);
    return built.case.properties?.['fullTitle'];
  }

  it('has the table and the position of the row in it', () => {
    const examples = [table('small', 'a', 'b'), table('large', 'c')];
    expect(fullTitleOf('Pay', 'Pay', 'b', examples)).toBe('Cart › Pay › small #2');
    expect(fullTitleOf('Pay', 'Pay', 'c', examples)).toBe('Cart › Pay › large #1');
    expect(fullTitleOf('Pay', 'Pay', 'c', examples, 'Members')).toBe('Cart › Members › Pay › large #1');
  });

  it('counts on over tables with the same name or none', () => {
    const examples = [table('', 'a', 'b'), table('small', 'c'), table('', 'd'), table('small', 'e')];
    expect(fullTitleOf('Pay', 'Pay', 'a', examples)).toBe('Cart › Pay › #1');
    expect(fullTitleOf('Pay', 'Pay', 'd', examples)).toBe('Cart › Pay › #3');
    expect(fullTitleOf('Pay', 'Pay', 'e', examples)).toBe('Cart › Pay › small #2');
  });

  it('is absent for a row that has a name of its own, and for a plain scenario', () => {
    expect(fullTitleOf('Pay by <method>', 'Pay by card', 'a', [table('small', 'a')])).toBeUndefined();
    expect(fullTitleOf('Open', 'Open', undefined, [])).toBeUndefined();
  });
});
