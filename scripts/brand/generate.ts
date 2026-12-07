// npm run brand: regenerates everything derived from src/brand/brand.ts and the mark source.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { brand } from "../../src/brand/brand";
import { brandCss, markPathsSource } from "./pure";

const root = path.resolve(import.meta.dirname, "../..");

writeFileSync(path.join(root, "src/web/components/brand/markPaths.ts"), markPathsSource());
writeFileSync(path.join(root, "src/web/brand.generated.css"), brandCss(brand));
console.log("brand: wrote markPaths.ts and brand.generated.css");
