import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanBuilt } from '../node_modules/@astryxdesign/cli/api/doctor/built-checks.mjs';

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

function printBreakdown() {
    const scan = scanBuilt(
        path.join(repoRoot, 'app'),
        ['@astryxdesign/core', '@astryxdesign/icons', '@astryxdesign/theme-neutral'],
    );
    const findings = scan.findings ?? [];
    const byRule = new Map();
    const byDir = new Map();
    for (const finding of findings) {
        const ruleKey = `${finding.category} | ${finding.message.split(':')[0]}`;
        byRule.set(ruleKey, (byRule.get(ruleKey) ?? 0) + 1);
        const parts = String(finding.file ?? '').split('/');
        const dir = parts[0] === 'components' && parts.length > 2
            ? `components/${parts[1]}`
            : (parts.length > 1 ? parts[0] : '(app root)');
        const stat = byDir.get(dir) ?? { total: 0, styling: 0, components: 0 };
        stat.total += 1;
        if (finding.category === 'Styling') stat.styling += 1;
        else stat.components += 1;
        byDir.set(dir, stat);
    }
    console.log('\n[astryx-purity] Breakdown by rule:');
    for (const [rule, count] of [...byRule.entries()].sort((a, b) => b[1] - a[1])) {
        console.log(`  ${String(count).padStart(4)}  ${rule}`);
    }
    console.log('\n[astryx-purity] Breakdown by module:');
    for (const [dir, stat] of [...byDir.entries()].sort((a, b) => b[1].total - a[1].total)) {
        console.log(`  ${String(stat.total).padStart(4)} (Styling ${String(stat.styling).padStart(3)}, Comp ${String(stat.components).padStart(3)})  ${dir}`);
    }
}

function main() {
    const breakdown = process.argv.includes('--breakdown');
    const budget = JSON.parse(fs.readFileSync(defaultBudgetPath, 'utf8'));
    const report = parsePurityDoctorReport(runDoctorJson());
    const result = evaluatePurityBudget(report, budget);

    console.log(
        `[astryx-purity] total=${report.total}/${budget.maxTotal} `
        + `(Styling ${report.styling}/${budget.maxStyling}, `
        + `Astryx components ${report.components}/${budget.maxComponents})`,
    );

    if (breakdown) {
        printBreakdown();
    }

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
