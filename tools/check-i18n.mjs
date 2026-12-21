import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const localeFiles = new URL('../apps/mobile/src/i18n/', import.meta.url);

async function loadKeys(fileName, exportName) {
  const fileUrl = new URL(fileName, localeFiles);
  const source = await readFile(fileUrl, 'utf8');
  const ast = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let object;

  function findExport(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === exportName && node.initializer) {
      let initializer = node.initializer;
      while (ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer) || ts.isParenthesizedExpression(initializer)) {
        initializer = initializer.expression;
      }
      if (ts.isObjectLiteralExpression(initializer)) object = initializer;
    }
    ts.forEachChild(node, findExport);
  }
  findExport(ast);
  if (!object) throw new Error(`Could not find the ${exportName} translation object in ${fileName}`);

  const keys = new Set();
  function visitObject(value, prefix = '') {
    for (const property of value.properties) {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) continue;
      const name = property.name;
      if (!name || (!ts.isIdentifier(name) && !ts.isStringLiteral(name) && !ts.isNumericLiteral(name))) continue;
      const key = name.text;
      const path = prefix ? `${prefix}.${key}` : key;
      keys.add(path);
      if (ts.isPropertyAssignment(property)) {
        let initializer = property.initializer;
        while (ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer) || ts.isParenthesizedExpression(initializer)) {
          initializer = initializer.expression;
        }
        if (ts.isObjectLiteralExpression(initializer)) visitObject(initializer, path);
      }
    }
  }
  visitObject(object);
  return keys;
}

const [english, french] = await Promise.all([loadKeys('en.ts', 'en'), loadKeys('fr.ts', 'fr')]);
const missingFrench = [...english].filter((key) => !french.has(key)).sort();
const missingEnglish = [...french].filter((key) => !english.has(key)).sort();

if (missingFrench.length || missingEnglish.length) {
  if (missingFrench.length) process.stderr.write(`Missing in fr.ts:\n${missingFrench.join('\n')}\n`);
  if (missingEnglish.length) process.stderr.write(`Missing in en.ts:\n${missingEnglish.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Translation keys match (${english.size} paths).\n`);
}
