// Summarises the flakiness runs: failures per test, variant and CPU throttle, with what each failure said.
// Usage: node flaky-summary.mjs results/flaky-normal.json results/flaky-throttle6.json
import { readFileSync } from 'node:fs';

const files = process.argv.slice(2);
if (!files.length) {
	console.error('Pass one or more Playwright JSON reports.');
	process.exit(1);
}

const strip = (text) => (text ?? '').replace(/\x1b\[[0-9;]*m/g, '');
const walk = (suite) => [
	...(suite.specs ?? []).flatMap((spec) =>
		spec.tests.flatMap((test) => test.results.map((result) => ({ title: spec.title, result, annotations: test.annotations ?? [] }))),
	),
	...(suite.suites ?? []).flatMap(walk),
];

const rows = new Map();
for (const file of files) {
	const report = JSON.parse(readFileSync(file, 'utf8'));
	for (const { title, result, annotations } of report.suites.flatMap(walk)) {
		const match = title.match(/^(ui|hybrid): (.*)$/);
		if (!match) continue;
		const [, variant, name] = match;
		const throttle = [...annotations, ...(result.annotations ?? [])].find((a) => a.type === 'cpu-throttle')?.description ?? '?';
		const key = `${name}|${throttle}`;
		const row = rows.get(key) ?? { name, throttle, ui: { runs: 0, failed: 0, ms: [], errors: [] }, hybrid: { runs: 0, failed: 0, ms: [], errors: [] } };
		const cell = row[variant];
		cell.runs++;
		if (result.status === 'passed') cell.ms.push(result.duration);
		else {
			cell.failed++;
			const message = strip(result.error?.message).split('\n').find((line) => line.trim()) ?? result.status;
			cell.errors.push(message.trim().slice(0, 140));
		}
		rows.set(key, row);
	}
}

const median = (values) => {
	if (!values.length) return '-';
	const sorted = [...values].sort((a, b) => a - b);
	return `${(sorted[Math.floor(sorted.length / 2)] / 1000).toFixed(1)} s`;
};
const cell = (c) => `${c.failed} of ${c.runs} failed, median ${median(c.ms)}`;

console.log('| Test | CPU | Clicking (ui) | Tools to get there (hybrid) |');
console.log('|---|---|---|---|');
for (const row of [...rows.values()].sort((a, b) => a.throttle.localeCompare(b.throttle) || a.name.localeCompare(b.name))) {
	console.log(`| ${row.name} | ${row.throttle}× | ${cell(row.ui)} | ${cell(row.hybrid)} |`);
}

const totals = {};
for (const row of rows.values()) {
	for (const variant of ['ui', 'hybrid']) {
		const t = (totals[`${variant}|${row.throttle}`] ??= { runs: 0, failed: 0 });
		t.runs += row[variant].runs;
		t.failed += row[variant].failed;
	}
}
console.log('\nTotals:');
for (const [key, t] of Object.entries(totals)) console.log(`  ${key.replace('|', ', CPU ')}×: ${t.failed} of ${t.runs} failed`);

console.log('\nFailures:');
for (const row of rows.values()) {
	for (const variant of ['ui', 'hybrid']) {
		const counts = {};
		for (const error of row[variant].errors) counts[error] = (counts[error] ?? 0) + 1;
		for (const [error, count] of Object.entries(counts)) console.log(`  [${row.throttle}× ${variant}] ${row.name}: ${count}× ${error}`);
	}
}
