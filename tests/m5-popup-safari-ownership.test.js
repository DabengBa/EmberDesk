import fs from 'node:fs';

test('Safari popup rules are owned by the React popup surfaces', () => {
    expect(fs.existsSync('../public/css/popup-safari-fix.css')).toBe(false);
    expect(fs.existsSync('../public/css/popup.css')).toBe(false);
});
