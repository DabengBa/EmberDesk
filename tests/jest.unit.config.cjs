module.exports = {
    rootDir: __dirname,
    extensionsToTreatAsEsm: ['.ts'],
    transform: { '^.+\\.ts$': '<rootDir>/helpers/jest-strip-typescript.cjs' },
    moduleNameMapper: {
        '^/react/login/workspace/runtime\\.js$': '<rootDir>/../app/compat/workspace-runtime.ts',
        '^/react/login/workspace/settings\\.js$': '<rootDir>/../app/compat/workspace-settings.ts',
        '^/react/login/workspace/characters\\.js$': '<rootDir>/../app/compat/workspace-characters.ts',
        '^/react/login/workspace/character-lifecycle\\.js$': '<rootDir>/../app/lib/characters/character-lifecycle-service.js',
    },
    testEnvironment: 'node',
    slowTestThreshold: 1,
    passWithNoTests: true,
};
