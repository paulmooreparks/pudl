'use strict';

async function finishRegression(primary, stages, report = console.error) {
  const failures = [];
  for (const [name, run] of stages) {
    try { await run(); }
    catch (error) { failures.push({ name, error }); }
  }
  for (const failure of failures) {
    try { report('Regression cleanup failure', failure.name, failure.error); } catch {}
  }
  if (!primary && failures.length) throw failures[0].error;
  return failures;
}

module.exports = { finishRegression };
