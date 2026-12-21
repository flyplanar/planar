import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const locales = [
  { name: 'en', path: `${root}apps/mobile/src/i18n/en.ts`, binding: 'en' },
  { name: 'fr', path: `${root}apps/mobile/src/i18n/fr.ts`, binding: 'fr' },
];

function unwrap(expression) {
  let node = expression;
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

function propertyName(name, sourceFile) {
  if (
    ts.isIdentifier(name) ||
    ts.isStringLiteral(name) ||
    ts.isNumericLiteral(name) ||
    ts.isNoSubstitutionTemplateLiteral(name)
  ) {
    return name.text;
  }
  if (ts.isComputedPropertyName(name) && ts.isStringLiteral(name.expression)) {
    return name.expression.text;
  }
  throw new Error(`Unsupported translation key syntax at ${sourceFile.fileName}:${name.getStart(sourceFile)}`);
}

function collectObjectKeys(object, prefix, keys, sourceFile) {
  for (const member of object.properties) {
    if (ts.isShorthandPropertyAssignment(member)) {
      keys.add([...prefix, member.name.text].join('.'));
      continue;
    }
    if (!ts.isPropertyAssignment(member)) {
      throw new Error(`Unsupported translation member at ${sourceFile.fileName}:${member.getStart(sourceFile)}`);
    }

    const key = propertyName(member.name, sourceFile);
    const value = unwrap(member.initializer);
    if (ts.isObjectLiteralExpression(value)) {
      collectObjectKeys(value, [...prefix, key], keys, sourceFile);
    } else {
      keys.add([...prefix, key].join('.'));
    }
  }
}

async function keysFor({ name, path, binding }) {
  const contents = await readFile(path, 'utf8');
  const sourceFile = ts.createSourceFile(path, contents, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  if (sourceFile.parseDiagnostics.length) {
    const diagnostic = sourceFile.parseDiagnostics[0];
    const location = diagnostic.start === undefined ? '' : `:${sourceFile.getLineAndCharacterOfPosition(diagnostic.start).line + 1}`;
    throw new Error(`Could not parse ${name} locale${location}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`);
  }

  let initializer;
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    const declaration = statement.declarationList.declarations.find(
      (candidate) => ts.isIdentifier(candidate.name) && candidate.name.text === binding,
    );
    if (declaration) initializer = declaration.initializer;
  }
  if (!initializer) throw new Error(`Could not find the ${binding} locale object in ${path}`);

  const object = unwrap(initializer);
  if (!ts.isObjectLiteralExpression(object)) throw new Error(`The ${binding} locale is not a static object`);

  const keys = new Set();
  collectObjectKeys(object, [], keys, sourceFile);
  return { name, keys };
}

const results = await Promise.all(locales.map(keysFor));
const [english, french] = results;
const onlyEnglish = [...english.keys].filter((key) => !french.keys.has(key)).sort();
const onlyFrench = [...french.keys].filter((key) => !english.keys.has(key)).sort();

if (onlyEnglish.length || onlyFrench.length) {
  if (onlyEnglish.length) {
    console.error(`Missing in fr (${onlyEnglish.length}):`);
    for (const key of onlyEnglish) console.error(`  ${key}`);
  }
  if (onlyFrench.length) {
    console.error(`Missing in en (${onlyFrench.length}):`);
    for (const key of onlyFrench) console.error(`  ${key}`);
  }
  process.exitCode = 1;
} else {
  console.log(`Translation key parity OK (${english.keys.size} keys in en and fr).`);
}
