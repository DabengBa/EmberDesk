const DICE_FORMULA_PATTERN = /^([1-9]\d*)?d([1-9]\d*)([+-]\d+)?$/i;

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
    return {
        numDice: match[1] ? Number(match[1]) : 1,
        numSides: Number(match[2]),
        modifier: match[3] ? Number(match[3]) : 0,
    };
}

export function validateDiceFormula(formula: string): boolean {
    return parseDiceFormula(formula) !== null;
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
