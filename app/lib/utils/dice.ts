const DICE_FORMULA_PATTERN = /^([1-9]\d*)?d([1-9]\d*)([+-]\d+)?$/i;
const MAX_DICE = 10_000;

export interface DiceRollResult {
    rolls: number[];
    modifier: number;
    total: number;
}

interface ParsedDiceFormula {
    numDice: number;
    numSides: number;
    modifier: number;
}

function parseDiceFormula(formula: string): ParsedDiceFormula | null {
    if (typeof formula !== 'string') {
        return null;
    }
    const match = DICE_FORMULA_PATTERN.exec(formula);
    if (!match) {
        return null;
    }
    const numDice = match[1] ? Number(match[1]) : 1;
    const numSides = Number(match[2]);
    const modifier = match[3] ? (Number(match[3]) || 0) : 0;
    if (!Number.isSafeInteger(numDice) || numDice > MAX_DICE || !Number.isSafeInteger(numSides) || !Number.isSafeInteger(modifier)) {
        return null;
    }
    return { numDice, numSides, modifier };
}

export function rollDice(formula: string, random: () => number = Math.random): DiceRollResult | false {
    const parsed = parseDiceFormula(formula);
    if (!parsed) {
        return false;
    }

    const rolls: number[] = [];
    let sum = 0;
    for (let i = 0; i < parsed.numDice; i++) {
        const value = 1 + Math.floor(random() * parsed.numSides);
        rolls.push(value);
        sum += value;
    }

    return {
        rolls,
        modifier: parsed.modifier,
        total: sum + parsed.modifier,
    };
}
