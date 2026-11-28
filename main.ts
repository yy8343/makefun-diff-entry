import { setFlagsFromString } from "node:v8";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

setFlagsFromString("--no-incremental-marking");

const solve = await import(new URL("./solve.js", import.meta.url).href);
const run = solve.run ?? solve.default.run;

const cases = JSON.parse(readFileSync("/input/cases.json", "utf8"));
const answers = new Array(cases.length);
for (let i = 0; i < cases.length; i++) {
  answers[i] = run(cases[i].input);
}
mkdirSync("/output", { recursive: true });
writeFileSync("/output/answers.json", JSON.stringify(answers));
