import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const defaultBudgetPath = path.join(__dirname, 'astryx-purity-budget.json');

/**
 * Parses `built-astryx-purity` finding counts from `astryx doctor --built app --json`.
 * @param {unknown} payload
 * @returns {{ status: string, total: number, styling: number, components: number, message: string }}
 */
export function parsePurityDoctorReport(payload) {
    const checks = /** @type {any} */ (payload)?.data?.checks;
    if (!Array.isArray(checks)) {
        throw new Error('Unexpected astryx doctor JSON output: missing data.checks array.');
    }
    const check = checks.find(item => item?.id === 'built-astryx-purity');
    if (!check) {
        throw new Error('Missing built-astryx-purity check in astryx doctor JSON output.');
    }
    const message = String(check.message ?? '');
    if (check.status === 'ok' && !/\d+\s+findings\b/.test(message)) {
        return { status: check.status, total: 0, styling: 0, components: 0, message };
    }
    const totalMatch = message.match(/\b(\d+)\s+findings\b/);
    if (!totalMatch) {
        throw new Error(`Could not parse finding count from built-astryx-purity message: "${message}"`);
    }
    const stylingMatch = message.match(/\bStyling\s+(\d+)\b/);
    const componentsMatch = message.match(/\bAstryx components\s+(\d+)\b/);
    return {
        status: String(check.status ?? 'unknown'),
        total: Number(totalMatch[1]),
        styling: stylingMatch ? Number(stylingMatch[1]) : 0,
        components: componentsMatch ? Number(componentsMatch[1]) : 0,
        message,
    };
}

/**
 * Evaluates current purity counts against the ratchet budget.
 * @param {{ total: number, styling: number, components: number }} counts
 * @param {{ maxTotal: number, maxStyling: number, maxComponents: number }} budget
 * @returns {{ ok: boolean, violations: string[], canTighten: boolean }}
 */
export function evaluatePurityBudget(counts, budget) {
    const violations = [];
    if (counts.total > budget.maxTotal) {
        violations.push(`total findings ${counts.total} exceeds budget ${budget.maxTotal} (+${counts.total - budget.maxTotal})`);
    }
    if (counts.styling > budget.maxStyling) {
        violations.push(`Styling findings ${counts.styling} exceeds budget ${budget.maxStyling} (+${counts.styling - budget.maxStyling})`);
    }
    if (counts.components > budget.maxComponents) {
        violations.push(`Astryx components findings ${counts.components} exceeds budget ${budget.maxComponents} (+${counts.components - budget.maxComponents})`);
    }
    const canTighten = violations.length === 0
        && (counts.total < budget.maxTotal || counts.styling < budget.maxStyling || counts.components < budget.maxComponents);
    return { ok: violations.length === 0, violations, canTighten };
}

function runDoctorJson() {
    const stdout = execFileSync('pnpm', ['exec', 'astryx', 'doctor', '--built', 'app', '--json'], {
        cwd: repoRoot,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(stdout);
}

function main() {
    const budget = JSON.parse(fs.readFileSync(defaultBudgetPath, 'utf8'));
    const report = parsePurityDoctorReport(runDoctorJson());
    const result = evaluatePurityBudget(report, budget);

    console.log(
        `[astryx-purity] total=${report.total}/${budget.maxTotal} `
        + `(Styling ${report.styling}/${budget.maxStyling}, `
        + `Astryx components ${report.components}/${budget.maxComponents})`,
    );

    if (!result.ok) {
        for (const violation of result.violations) {
            console.error(`[astryx-purity] FAIL: ${violation}`);
        }
        process.exit(1);
    }

    if (result.canTighten) {
        console.log(
            '[astryx-purity] Budget can be tightened in scripts/astryx-purity-budget.json '
            + `to { maxTotal: ${report.total}, maxStyling: ${report.styling}, maxComponents: ${report.components} }.`,
        );
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    main();
}
