// Runs once before all tests: wait until no other Jarvis test run is going on this PC (see run-lock.js).
const { acquire, release } = require('./run-lock');
module.exports = async () => {
  await acquire();
  process.on('exit', release);
  return release;   // Playwright calls this when the run ends
};
