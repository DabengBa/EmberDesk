export class AbortReason {
    reason: string;

    constructor(reason: string) {
        this.reason = reason;
    }

    toString(): string {
        return this.reason;
    }
}
