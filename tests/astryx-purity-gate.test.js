import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { evaluatePurityBudget, parsePurityDoctorReport } from '../scripts/astryx-purity-gate.mjs';

describe('astryx purity ratchet gate', () => {
    test('parses finding totals and category breakdown from doctor JSON', () => {
        const parsed = parsePurityDoctorReport({
            data: {
                checks: [
                    {
                        id: 'built-astryx-purity',
                        status: 'warn',
                        message: '1175 findings (Styling 928, Astryx components 247): sample.tsx:1 raw `<input>`',
                    },
                ],
            },
        });
        expect(parsed).toMatchObject({
            status: 'warn',
            total: 1175,
            styling: 928,
            components: 247,
        });
    });

    test('treats clean ok report without findings count as zero', () => {
        const parsed = parsePurityDoctorReport({
            data: {
                checks: [
                    {
                        id: 'built-astryx-purity',
                        status: 'ok',
                        message: 'Source uses Astryx well.',
                    },
                ],
            },
        });
        expect(parsed).toMatchObject({ total: 0, styling: 0, components: 0 });
    });

    test('fails when any metric regresses above budget and flags tighten opportunities', () => {
        const budget = { maxTotal: 1175, maxStyling: 928, maxComponents: 247 };

        expect(evaluatePurityBudget({ total: 1175, styling: 928, components: 247 }, budget)).toEqual({
            ok: true,
            violations: [],
            canTighten: false,
        });

        expect(evaluatePurityBudget({ total: 1170, styling: 923, components: 247 }, budget)).toEqual({
            ok: true,
            violations: [],
            canTighten: true,
        });

        const regressed = evaluatePurityBudget({ total: 1176, styling: 928, components: 248 }, budget);
        expect(regressed.ok).toBe(false);
        expect(regressed.violations).toHaveLength(2);
    });

    test('committed purity budget file has valid non-negative ceilings', () => {
        const budget = JSON.parse(
            fs.readFileSync(new URL('../scripts/astryx-purity-budget.json', import.meta.url), 'utf8'),
        );
        expect(Number.isInteger(budget.maxTotal) && budget.maxTotal >= 0).toBe(true);
        expect(Number.isInteger(budget.maxStyling) && budget.maxStyling >= 0).toBe(true);
        expect(Number.isInteger(budget.maxComponents) && budget.maxComponents >= 0).toBe(true);
    });
});
