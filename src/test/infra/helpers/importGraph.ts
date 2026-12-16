import ts from "typescript";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";

export interface ImportEdge {
  target: string;
  kind: string;
  specifier: string;
}

export interface UnresolvedImport {
  file: string;
  specifier: string;
  kind: string;
}

export interface ImportGraphResult {
  roots: Record<string, string[]>;
  reachableByRoot: Record<string, string[]>;
  reachableAll: Set<string>;
  unreachableProduction: string[];
  unresolved: UnresolvedImport[];
  edges: Map<string, ImportEdge[]>;
  sourceFiles: string[];
}

const CODE_FILE = /\.[cm]?[jt]sx?$/;
const ASSET_FILE = /\.(css|scss|png|jpg|jpeg|gif|svg|ico|webp|woff2?|ttf|otf)$/i;

export function trackedFiles(root: string): string[] {
  return execSync("git ls-files --cached --others --exclude-standard", {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)
    .filter((file) => fs.existsSync(path.join(root, file)));
}

export function buildImportGraph(root: string): ImportGraphResult {
  const rel = (file: string) => path.relative(root, path.normalize(file)).split(path.sep).join("/");
  const abs = (file: string) => path.join(root, file);
  const tracked = trackedFiles(root);
  const trackedSet = new Set(tracked);
  const sourceFiles = tracked.filter(
    (file) =>
      CODE_FILE.test(file) &&
      (file.startsWith("src/") || file.startsWith("scripts/") || file.startsWith("electron/"))
  );

  const compilerOptions: ts.CompilerOptions = {
    baseUrl: root,
    paths: { "@/*": ["src/*"] },
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    allowImportingTsExtensions: true,
    resolveJsonModule: true,
    allowJs: true,
    checkJs: false,
    noEmit: true,
  };

  function resolveModule(specifier: string, containingFile: string): string | null {
    if (!specifier || specifier.startsWith("node:") || ASSET_FILE.test(specifier)) return null;

    const resolved = ts.resolveModuleName(
      specifier,
      abs(containingFile),
      compilerOptions,
      ts.sys
    ).resolvedModule;
    if (resolved) {
      const r = rel(resolved.resolvedFileName);
      return trackedSet.has(r) ? r : null;
    }

    let candidate: string;
    if (specifier.startsWith("@/")) candidate = path.join(root, "src", specifier.slice(2));
    else if (specifier.startsWith("."))
      candidate = path.resolve(path.dirname(abs(containingFile)), specifier);
    else return null;

    const candidates: string[] = [];
    if (path.extname(candidate)) candidates.push(candidate);
    for (const ext of [".ts", ".tsx", ".js", ".jsx", ".mts", ".cts", ".json"]) {
      candidates.push(candidate + ext);
      candidates.push(path.join(candidate, `index${ext}`));
    }
    for (const item of candidates) {
      const r = rel(item);
      if (trackedSet.has(r)) return r;
    }
    return null;
  }

  function literalsInExpression(expression: ts.Expression | undefined): string[] {
    if (!expression) return [];
    if (ts.isStringLiteralLike(expression)) return [expression.text];
    if (ts.isTemplateExpression(expression) && expression.templateSpans.length === 0) {
      return [expression.head.text];
    }
    return [];
  }

  const edges = new Map<string, ImportEdge[]>();
  const unresolved: UnresolvedImport[] = [];

  for (const file of sourceFiles) {
    const full = abs(file);
    const text = fs.readFileSync(full, "utf8");
    const source = ts.createSourceFile(full, text, ts.ScriptTarget.ES2022, true);
    const specs: Array<{ specifier: string; kind: string }> = [];

    function visit(node: ts.Node): void {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
          specs.push({
            specifier: node.moduleSpecifier.text,
            kind: ts.isImportDeclaration(node) ? "import" : "export",
          });
        }
      } else if (ts.isImportEqualsDeclaration(node)) {
        const ref = node.moduleReference;
        if (ts.isExternalModuleReference(ref) && ts.isStringLiteralLike(ref.expression)) {
          specs.push({ specifier: ref.expression.text, kind: "import-equals" });
        }
      } else if (ts.isCallExpression(node)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments.length) {
          for (const lit of literalsInExpression(node.arguments[0])) {
            specs.push({ specifier: lit, kind: "dynamic-import" });
          }
        } else if (
          ts.isIdentifier(node.expression) &&
          node.expression.text === "require" &&
          node.arguments.length
        ) {
          for (const lit of literalsInExpression(node.arguments[0])) {
            specs.push({ specifier: lit, kind: "require" });
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);

    const targets: ImportEdge[] = [];
    for (const spec of specs) {
      if (ASSET_FILE.test(spec.specifier)) continue;
      const target = resolveModule(spec.specifier, file);
      if (target) targets.push({ target, kind: spec.kind, specifier: spec.specifier });
      else if (spec.specifier.startsWith(".") || spec.specifier.startsWith("@/")) {
        unresolved.push({ file, ...spec });
      }
    }
    edges.set(file, targets);
  }

  function reach(roots: string[]): string[] {
    const seen = new Set<string>();
    const stack = [...roots];
    while (stack.length) {
      const file = stack.pop();
      if (!file || seen.has(file)) continue;
      seen.add(file);
      for (const edge of edges.get(file) ?? []) stack.push(edge.target);
    }
    return [...seen].sort();
  }

  const roots = {
    web: ["src/main.tsx"],
    saveWorker: ["src/persistence/backends/saveWorker.ts"],
    simulationScript: ["scripts/run-simulation.ts"],
    electron: ["electron/main.cjs", "electron/preload.cjs"],
  };

  const reachableByRoot = Object.fromEntries(
    Object.entries(roots).map(([name, files]) => [name, reach(files)])
  );
  const reachableAll = new Set(Object.values(reachableByRoot).flat());
  const productionCandidates = tracked.filter(
    (file) =>
      file.startsWith("src/") &&
      !file.startsWith("src/test/") &&
      CODE_FILE.test(file) &&
      !file.endsWith(".d.ts")
  );
  const unreachableProduction = productionCandidates.filter((file) => !reachableAll.has(file));

  return {
    roots,
    reachableByRoot,
    reachableAll,
    unreachableProduction,
    unresolved,
    edges,
    sourceFiles,
  };
}
