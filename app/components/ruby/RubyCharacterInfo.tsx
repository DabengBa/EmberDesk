import { useEffect, useState } from 'react';

export function RubyCharacterInfo({ avatar }: { avatar: string }) {
    const [count, setCount] = useState<number | null>(null);
    useEffect(() => {
        let active = true;
        const url = '/react/login/workspace/characters.js';
        void import(/* @vite-ignore */ url).then(module => {
            const character = module.characters.find((item: { avatar?: string }) => item.avatar === avatar);
            const ruby = character?.data?.extensions?.RubyAnalyzer;
            if (active && ruby && typeof ruby === 'object') setCount(Array.isArray(ruby.presets) ? ruby.presets.length : 0);
        }).catch(() => { if (active) setCount(null); });
        return () => { active = false; };
    }, [avatar]);
    return count === null ? null : <p>剧情分析（Ruby） · {count} 个方案</p>;
}
