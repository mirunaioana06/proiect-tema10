// Configurație separată: E2E are nevoie de build-ul clientului și de un browser,
// deci nu rulează la fiecare `npm test`.
export default {
  rootDir: '..',
  testMatch: ['<rootDir>/e2e/**/*.e2e.test.js'],
  testEnvironment: 'node',
  transform: {},
  testTimeout: 90000,
};
