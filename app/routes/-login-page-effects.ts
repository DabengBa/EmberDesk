import { useEffect, type RefObject } from 'react';

export function useLockoutCountdown(lockoutSeconds: number | null, setLockoutSeconds: (value: number | null | ((current: number | null) => number | null)) => void, isLockedOut: boolean) {
    useEffect(() => {
        if (!isLockedOut) return;
        const timerId = window.setInterval(() => {
            setLockoutSeconds(current => {
                if (current === null || current <= 1) return null;
                return current - 1;
            });
        }, 1000);
        return () => window.clearInterval(timerId);
    }, [isLockedOut, setLockoutSeconds]);
}

export function useRecoveryFocus(wasLoginVisibleRef: RefObject<boolean>, loginVisible: boolean, recoveryStep: 1 | 2) {
    useEffect(() => {
        const wasLoginVisible = wasLoginVisibleRef.current;
        wasLoginVisibleRef.current = loginVisible;
        if (!loginVisible) {
            const targetId = recoveryStep === 1 ? 'recoverHandle' : 'recoveryCode';
            window.requestAnimationFrame(() => document.getElementById(targetId)?.focus());
            return;
        }
        if (!wasLoginVisible) document.getElementById('forgotLink')?.focus();
    }, [loginVisible, recoveryStep, wasLoginVisibleRef]);
}
