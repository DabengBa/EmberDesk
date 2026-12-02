module.exports = {
    rootDir: __dirname,
    extensionsToTreatAsEsm: ['.ts'],
    transform: { '^.+\\.ts$': '<rootDir>/helpers/jest-strip-typescript.cjs' },
    moduleNameMapper: {
        '^/react/login/workspace/chat-ops\\.js$': '<rootDir>/../app/lib/chat/chat-ops-service.js',
        '^/react/login/workspace/runtime\\.js$': '<rootDir>/../app/compat/workspace-runtime.ts',
        '^/react/login/workspace/settings\\.js$': '<rootDir>/../app/compat/workspace-settings.ts',
        '^/react/login/workspace/characters\\.js$': '<rootDir>/../app/compat/workspace-characters.ts',
        '^/react/login/workspace/character-lifecycle\\.js$': '<rootDir>/../app/lib/characters/character-lifecycle-service.js',
        '^/react/login/workspace/chat\\.js$': '<rootDir>/../app/lib/chat/index.js',
        '^/react/login/workspace/main-chat/chat-message-commands\\.js$': '<rootDir>/../app/components/main-chat/chat-message-commands.js',
        '^/react/login/workspace/main-chat/chat-message-reasoning-commands\\.js$': '<rootDir>/../app/components/main-chat/chat-message-reasoning-commands.js',
    },
    testEnvironment: 'node',
    slowTestThreshold: 1,
    passWithNoTests: true,
};
