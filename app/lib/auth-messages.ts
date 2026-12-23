import { translate } from './i18n/index.ts';

/**
 * Shared login/setup copy.
 *
 * The English strings are both the copy and the translation keys; the
 * Simplified Chinese text lives in `public/locales/zh-cn.json`. Translation
 * goes through the compat bridge so these module-level maps (used by Zod
 * schemas and TanStack Query helpers) never touch the legacy shell directly —
 * the standalone /login and /setup bundles must stay free of `public/script.js`
 * and `app/lib/settings/power-user.ts`.
 */

export const loginMessages = {
    get handleRequired(): string { return translate('Please enter a username'); },
    get codeRequired(): string { return translate('Please enter a recovery code'); },
    get genericError(): string { return translate('An error occurred. Please try again later.'); },
    get incorrectCredentials(): string { return translate('Incorrect username or password'); },
    get userDisabled(): string { return translate('This account is disabled'); },
    get userNotFound(): string { return translate('User not found'); },
    get incorrectCode(): string { return translate('Incorrect recovery code'); },
    get missingFields(): string { return translate('Please fill in the required fields'); },
    get tooManyLoginAttempts(): string { return translate('Too many attempts. Try again later or reset your password.'); },
    get tooManyRecoveryAttempts(): string { return translate('Too many attempts. Try again later or contact your administrator.'); },
    get passwordTooShort(): string { return translate('Password must be at least 8 characters long'); },
    get signingIn(): string { return translate('Signing in...'); },
    get showPassword(): string { return translate('Show password'); },
    get hidePassword(): string { return translate('Hide password'); },
};

/** Server error text → translation key for the same message. */
const loginServerErrors = new Map<string, string>([
    ['Incorrect credentials', 'Incorrect username or password'],
    ['User is disabled', 'This account is disabled'],
    ['User not found', 'User not found'],
    ['Incorrect code', 'Incorrect recovery code'],
    ['Missing required fields', 'Please fill in the required fields'],
    ['Password must be at least 8 characters long', 'Password must be at least 8 characters long'],
    ['Too many attempts. Try again later or recover your password.', 'Too many attempts. Try again later or reset your password.'],
    ['Too many attempts. Try again later or contact your admin.', 'Too many attempts. Try again later or contact your administrator.'],
]);

/**
 * Returns user-facing copy for known auth API errors.
 */
export function getLoginErrorMessage(message: unknown): string {
    if (typeof message !== 'string') {
        return loginMessages.genericError;
    }

    const key = loginServerErrors.get(message);
    return key ? translate(key) : (message || loginMessages.genericError);
}

/**
 * Builds the post-login home URL, preserving all query params except noauto.
 */
export function buildHomeRedirectUrl(href: string): string {
    const currentUrl = new URL(href);
    currentUrl.searchParams.delete('noauto');
    currentUrl.pathname = '/';
    return currentUrl.toString();
}

export interface PasswordVisibilityState {
    type: 'text' | 'password';
    iconClassName: string;
    ariaPressed: 'true' | 'false';
    ariaLabel: string;
}

/**
 * Gets the next visible state for the password field and toggle button.
 */
export function getPasswordVisibilityState(currentType: string): PasswordVisibilityState {
    if (currentType === 'password') {
        return {
            type: 'text',
            iconClassName: 'fa-solid fa-eye-slash',
            ariaPressed: 'true',
            ariaLabel: loginMessages.hidePassword,
        };
    }

    return {
        type: 'password',
        iconClassName: 'fa-solid fa-eye',
        ariaPressed: 'false',
        ariaLabel: loginMessages.showPassword,
    };
}

/**
 * Determines which recovery step is active.
 */
export function getRecoveryStep(state: { step1Display: string; step2Display: string }): 1 | 2 {
    return state.step1Display === 'none' && state.step2Display !== 'none' ? 2 : 1;
}

/**
 * Formats the login lockout countdown copy.
 */
export function formatLockoutMessage(remaining: number): string {
    const template = translate('Account locked. Try again in ${0} seconds.');
    return template.replace('${0}', String(remaining));
}

export const setupMessages = {
    get handleRequired(): string { return translate('Please enter a username'); },
    get passwordRequired(): string { return translate('Please enter a password'); },
    get passwordMismatch(): string { return translate('The passwords do not match'); },
    get genericError(): string { return translate('An error occurred. Please try again later.'); },
    get userExists(): string { return translate('This username is already taken'); },
    get setupComplete(): string { return translate('Setup complete. Signing you in...'); },
    get missingFields(): string { return translate('Please fill in the required fields'); },
    get passwordTooShort(): string { return translate('Password must be at least 8 characters long'); },
    get creating(): string { return translate('Creating...'); },
    get setting(): string { return translate('Setting up...'); },
    get showPassword(): string { return translate('Show password'); },
    get hidePassword(): string { return translate('Hide password'); },
};

/** Server error text → translation key for the same message. */
const setupServerErrors = new Map<string, string>([
    ['Setup already completed', 'Setup is already complete. Please sign in.'],
    ['Missing required fields', 'Please fill in the required fields'],
    ['Password must be at least 8 characters long', 'Password must be at least 8 characters long'],
    ['Invalid handle', 'The username format is invalid'],
    ['User already exists', 'This username is already taken'],
]);

/**
 * Returns user-facing copy for known setup API errors.
 */
export function getSetupErrorMessage(message: unknown): string {
    if (typeof message !== 'string') {
        return setupMessages.genericError;
    }

    const key = setupServerErrors.get(message);
    return key ? translate(key) : (message || setupMessages.genericError);
}

/**
 * Gets the next visible state for a setup password field and toggle button.
 */
export function getSetupPasswordVisibilityState(currentType: string): PasswordVisibilityState {
    if (currentType === 'password') {
        return {
            type: 'text',
            iconClassName: 'fa-solid fa-eye-slash',
            ariaPressed: 'true',
            ariaLabel: setupMessages.hidePassword,
        };
    }

    return {
        type: 'password',
        iconClassName: 'fa-solid fa-eye',
        ariaPressed: 'false',
        ariaLabel: setupMessages.showPassword,
    };
}

/**
 * Builds the setup request body for the selected setup mode.
 */
export function buildSetupRequestBody(
    mode: 'fresh' | 'set-password',
    data: { handle: string; name: string; password: string },
): { handle?: string; name?: string; password: string } {
    const body: { handle?: string; name?: string; password: string } = { password: data.password };
    if (mode === 'fresh') {
        body.handle = data.handle;
        body.name = data.name;
    }
    return body;
}
