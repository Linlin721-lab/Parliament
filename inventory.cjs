const fs = require("node:fs");
const packages = require("./package-lock.json").packages;
const rows = Object.entries(packages).filter(([key]) => key).map(([key, p]) =>
  [key.split("node_modules/").pop(), p.version, p.license || "UNKNOWN", p.resolved].join("\t")
);
fs.writeFileSync("DEPENDENCIES.tsv", ["package\tversion\tlicense\tsource", ...rows, ""].join("\n"));
