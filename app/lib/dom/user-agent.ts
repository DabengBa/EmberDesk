export interface ParsedUserAgent {
    browser: { name: string };
    os: { name: string };
    platform: { type: 'desktop' | 'mobile' | 'tablet' };
}

export function parseUserAgent(ua: unknown): ParsedUserAgent | null {
    if (typeof ua !== 'string' || !ua) {
        return null;
    }
    const isIPad = /iPad/i.test(ua);
    const isIOS = /iPhone|iPod|iPad/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    const isTablet = isIPad || (isAndroid && !/Mobile/i.test(ua)) || /Tablet|PlayBook|Silk/i.test(ua);
    const isMobileDevice = !isTablet && (isIOS || /Mobile|iPhone|iPod|Windows Phone|webOS|BlackBerry|Opera Mini|IEMobile/i.test(ua));
    const platformType = isTablet ? 'tablet' : isMobileDevice ? 'mobile' : 'desktop';

    let osName = '';
    if (isIOS) osName = 'iOS';
    else if (isAndroid) osName = 'Android';
    else if (/CrOS/i.test(ua)) osName = 'Chrome OS';
    else if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
    else if (/Linux/i.test(ua)) osName = 'Linux';

    let browserName = '';
    if (/Edg\/|EdgA\/|EdgiOS\//i.test(ua)) browserName = 'Microsoft Edge';
    else if (/SamsungBrowser\//i.test(ua)) browserName = 'Samsung Internet';
    else if (/OPR\/|OPT\/|Opera/i.test(ua)) browserName = 'Opera';
    else if (/Firefox|FxiOS/i.test(ua)) browserName = 'Firefox';
    else if (/Chrome|CriOS/i.test(ua)) browserName = 'Chrome';
    else if (/Safari/i.test(ua)) browserName = 'Safari';

    return {
        browser: { name: browserName },
        os: { name: osName },
        platform: { type: platformType },
    };
}
