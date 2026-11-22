const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    testPathIgnorePatterns: ['/node_modules/', '/.sfdx/'],
    passWithNoTests: true,
    coverageThreshold: {
        global: { lines: 90 }
    },
    // Stub platform-only imports that have no npm package (resolved at Salesforce runtime only).
    moduleNameMapper: {
        '^@salesforce/user/Id$': '<rootDir>/__mocks__/@salesforce/user/Id.js'
    }
};
