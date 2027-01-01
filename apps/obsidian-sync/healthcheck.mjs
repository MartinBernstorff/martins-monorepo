import { globSync, readFileSync } from "node:fs";

const [log] = globSync(`${process.env.XDG_CONFIG_HOME}/obsidian-headless/sync/*/sync.log`);
const progress = /^\[(\S+)\] (?:Fully synced|Downloaded|Upload complete|Accepted)/gmu;
const last = log && [...readFileSync(log, "utf8").matchAll(progress)].at(-1);
const minutes = last ? (Date.now() - Date.parse(last[1])) / 60_000 : Infinity;
console.log(last ? `Last synced ${minutes.toFixed(1)} minutes ago` : "Not synced since it started");
process.exit(minutes < 10 ? 0 : 1);
