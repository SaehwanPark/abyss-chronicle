import { readFileSync, statSync } from 'node:fs';
import { relative, sep } from 'node:path';
import ts from 'typescript';

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly key: string;
}

const nullishFlags = ts.TypeFlags.Null | ts.TypeFlags.Undefined;
const logicalFlags = ts.TypeFlags.BooleanLike | nullishFlags | ts.TypeFlags.Never;
const falsyValueFlags =
  ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike;

function members(type: ts.Type): readonly ts.Type[] {
  return type.isUnion() ? type.types : [type];
}

function couldDiscardValue(type: ts.Type, rhs: ts.Expression, checker: ts.TypeChecker): boolean {
  const parts = members(type);
  const nullable = parts.some((part) => (part.flags & nullishFlags) !== 0);
  if (!nullable) return false;
  const canBeFalsy = parts.some((part) => {
    if (part.isStringLiteral()) return part.value.length === 0;
    if (part.isNumberLiteral()) return part.value === 0;
    return (part.flags & falsyValueFlags) !== 0;
  });
  if (canBeFalsy) return true;
  const booleanLeft = parts.some((part) => (part.flags & ts.TypeFlags.BooleanLike) !== 0);
  const booleanRight = members(checker.getTypeAtLocation(rhs)).every(
    (part) => (part.flags & logicalFlags) !== 0,
  );
  return booleanLeft && (!booleanRight || rhs.kind === ts.SyntaxKind.TrueKeyword);
}

function isLogicalContext(node: ts.Expression): boolean {
  const parent = node.parent;
  if (ts.isParenthesizedExpression(parent)) return isLogicalContext(parent);
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) {
    return parent.expression === node;
  }
  if (ts.isForStatement(parent) || ts.isConditionalExpression(parent)) return parent.condition === node;
  if (ts.isBinaryExpression(parent)) {
    if (parent.operatorToken.kind === ts.SyntaxKind.BarBarToken) return isLogicalContext(parent);
    if (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      return parent.left === node || isLogicalContext(parent);
    }
  }
  if (ts.isPrefixUnaryExpression(parent)) return parent.operator === ts.SyntaxKind.ExclamationToken;
  return ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) &&
    parent.expression.text === 'Boolean';
}

function scopeName(node: ts.Node, source: ts.SourceFile): string {
  for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
    if ((ts.isFunctionDeclaration(parent) || ts.isMethodDeclaration(parent) ||
         ts.isVariableDeclaration(parent)) && parent.name) {
      return parent.name.getText(source);
    }
    if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) &&
        ['it', 'test'].includes(parent.expression.text)) {
      const [title] = parent.arguments;
      if (title && ts.isStringLiteralLike(title)) return title.text;
    }
  }
  return '<module>';
}

function checkSourceWhitespace(file: string, source: ts.SourceFile): void {
  // Escapes can express these characters in strings without embedding them in source.
  for (const match of source.text.matchAll(/[\t\u00a0]/g)) {
    const { line, character } = source.getLineAndCharacterOfPosition(match.index);
    const name = match[0] === '\t' ? '하드 탭' : '비분리 공백';
    process.stderr.write(`${file}:${line + 1}:${character + 1}: ${name}을 사용하지 마세요.\n`);
    process.exitCode = 1;
  }
}

function checkFile(file: string, source: ts.SourceFile, checker: ts.TypeChecker): Finding[] {
  const findings: Finding[] = [];
  const checkedComments = new Set<number>();
  const isTest = /^(tests|e2e)\//.test(file);
  const add = (rule: string, node: ts.Node, snippet = node.getText(source), position = node.getStart(source)) => {
    const line = source.getLineAndCharacterOfPosition(position).line + 1;
    const context = scopeName(node, source).replace(/\s+/g, ' ');
    const key = [file, rule, context, snippet.replace(/\s+/g, ' ')].join('\t');
    findings.push({ file, line, key });
  };
  const isAny = (node: ts.Node) => (checker.getTypeAtLocation(node).flags & ts.TypeFlags.Any) !== 0;
  const acceptsUnknown = (type: ts.Type | undefined) =>
    type !== undefined && (type.flags & ts.TypeFlags.Unknown) !== 0;

  function checkComments(node: ts.Node) {
    const ranges = [
      ...(ts.getLeadingCommentRanges(source.text, node.getFullStart()) ?? []),
      ...(ts.getTrailingCommentRanges(source.text, node.end) ?? []),
    ];
    for (const { pos, end } of ranges) {
      if (checkedComments.has(pos)) continue;
      checkedComments.add(pos);
      const comment = source.text.slice(pos, end);
      const directive = comment.match(/^\/\/[ \t]*@(ts-ignore|ts-nocheck|ts-expect-error)\b(.*)$/m);
      const blockDirective = comment.match(/^\/\*[ \t]*@(ts-ignore|ts-nocheck|ts-expect-error)\b([^*]*)/m);
      const match = directive ?? blockDirective;
      if (!match) continue;
      if (isTest && match[1] === 'ts-expect-error' && /\p{L}/u.test(match[2] ?? '')) continue;
      add('type-suppression', node, comment, pos);
    }
  }

  function visit(node: ts.Node) {
    checkComments(node);
    if (node.kind === ts.SyntaxKind.AnyKeyword) add('explicit-any', node);
    if (ts.isNonNullExpression(node) ||
        (ts.isPropertyDeclaration(node) || ts.isVariableDeclaration(node)) && node.exclamationToken) {
      add('non-null-assertion', node);
    }
    if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      const target = checker.getTypeAtLocation(node.type);
      if (node.type.getText(source) !== 'const' && !acceptsUnknown(target) &&
          (isAny(node.expression) || !checker.isTypeAssignableTo(checker.getTypeAtLocation(node.expression), target))) {
        add('unsafe-assertion', node);
      }
    }
    if (ts.isVariableDeclaration(node) && node.initializer && isAny(node.initializer) &&
        !acceptsUnknown(node.type && checker.getTypeAtLocation(node.type))) {
      add('unsafe-any-flow', node.initializer);
    }
    const returnValue = ts.isReturnStatement(node) ? node.expression :
      ts.isArrowFunction(node) && ts.isExpression(node.body) ? node.body : undefined;
    if (returnValue && isAny(returnValue) && !acceptsUnknown(checker.getContextualType(returnValue))) {
      add('unsafe-any-flow', returnValue);
    }
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        isAny(node.expression)) {
      add('unsafe-any-access', node);
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      if (node.expression.kind !== ts.SyntaxKind.ImportKeyword && isAny(node.expression)) {
        add('unsafe-any-call', node);
      }
      for (const arg of node.arguments ?? []) {
        const expected = checker.getContextualType(arg);
        if (isAny(arg) && expected && (expected.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) === 0) {
          add('unsafe-any-argument', arg);
        }
      }
    }
    if (ts.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      if (operatorToken.kind === ts.SyntaxKind.EqualsToken && isAny(right) &&
          !acceptsUnknown(checker.getTypeAtLocation(left))) {
        add('unsafe-any-flow', right);
      }
      if ((operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken ||
           operatorToken.kind === ts.SyntaxKind.BarBarToken && !isLogicalContext(node)) &&
          couldDiscardValue(checker.getTypeAtLocation(left), right, checker)) {
        add('nullable-fallback', node);
      }
    }
    if (ts.isConditionalExpression(node) &&
        node.whenTrue.getText(source) === node.condition.getText(source) &&
        couldDiscardValue(checker.getTypeAtLocation(node.condition), node.whenFalse, checker)) {
      add('nullable-fallback', node);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return findings;
}

function run(): void {
  const cwd = process.cwd();
  // These are update targets in the development workflow, including in draft snapshots.
  for (const path of ['README.md', 'README.en.md', 'CHANGELOG.md', 'docs/PROJECT_PROPOSAL.md', 'docs/UI_UX_DESIGN.md']) {
    if (!statSync(path, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`핵심 문서 갱신 경로가 누락됐습니다: ${path}`);
    }
  }
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, cwd);
  const [error] = parsed.errors;
  if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'));

  const requiredStrictFlags = [
    'alwaysStrict', 'noImplicitAny', 'noImplicitThis', 'strictBindCallApply', 'strictBuiltinIteratorReturn',
    'strictFunctionTypes', 'strictNullChecks', 'strictPropertyInitialization', 'useUnknownInCatchVariables',
  ] as const;
  if (parsed.options.noCheck) {
    throw new Error('noCheck는 TypeScript 검사를 건너뜁니다.');
  }
  if (!parsed.options.strict || !parsed.options.noUncheckedIndexedAccess ||
      !parsed.options.exactOptionalPropertyTypes ||
      requiredStrictFlags.some((flag) => parsed.options[flag] === false)) {
    throw new Error('코드 품질 검사에 필요한 strict 타입 검사 옵션이 비활성화됐습니다.');
  }

  const requiredFiles = ts.sys.readDirectory(cwd, ['.ts', '.tsx', '.mts', '.cts'], undefined, [
    'src/**/*', 'tools/**/*', 'tests/**/*', 'e2e/**/*', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts',
  ]);
  const projectFiles = new Set(parsed.fileNames);
  for (const path of requiredFiles) {
    if (!projectFiles.has(path)) throw new Error(`타입 검사에서 제외된 파일: ${relative(cwd, path)}`);
  }

  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();
  const findings = parsed.fileNames.flatMap((path) => {
    const source = program.getSourceFile(path);
    if (!source) throw new Error(`타입 검사 파일을 읽지 못했습니다: ${path}`);
    const file = relative(cwd, path).split(sep).join('/');
    checkSourceWhitespace(file, source);
    return checkFile(file, source, checker);
  });

  if (process.argv.includes('--list')) {
    process.stdout.write(findings.map(({ key }) => key).sort().join('\n') + '\n');
    return;
  }

  const baseline = readFileSync('docs/audit/code-quality-baseline.tsv', 'utf8').split(/\r?\n/).filter(Boolean);
  const remaining = new Map<string, number>();
  for (const key of baseline) remaining.set(key, (remaining.get(key) ?? 0) + 1);
  for (const { file, line, key } of findings) {
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      remaining.set(key, count - 1);
      continue;
    }
    process.stderr.write(`${file}:${line}: 신규 위반 ${key.split('\t').slice(1).join(' / ')}\n`);
    process.exitCode = 1;
  }
  for (const [key, count] of remaining) {
    if (count === 0) continue;
    process.stderr.write(`해결된 기존 항목을 기준표에서 삭제하세요 (${count}건): ${key}\n`);
    process.exitCode = 1;
  }
}

run();
