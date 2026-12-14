import { chromium } from '@playwright/test';

export function launchPerformanceBrowser() {
    return chromium.launch({ headless: true });
}
