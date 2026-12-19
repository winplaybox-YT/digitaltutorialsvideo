/** Small dependency-free syntax highlighter for the code scenes (good enough for teaching visuals). */
export type TokenKind = 'keyword' | 'string' | 'comment' | 'number' | 'function' | 'type' | 'tag' | 'attr' | 'punct' | 'plain' | 'prompt';
export interface Token { text: string; kind: TokenKind }

const KEYWORDS: Record<string, string[]> = {
  js: ['const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'new', 'class', 'extends', 'import', 'from', 'export', 'default', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'typeof', 'instanceof', 'in', 'of', 'this', 'super', 'null', 'undefined', 'true', 'false', 'yield', 'static', 'get', 'set', 'delete', 'void'],
  ts: ['interface', 'type', 'enum', 'implements', 'public', 'private', 'protected', 'readonly', 'as', 'keyof', 'namespace', 'declare', 'abstract', 'satisfies', 'unknown', 'never', 'any', 'string', 'number', 'boolean'],
  py: ['def', 'return', 'if', 'elif', 'else', 'for', 'while', 'in', 'not', 'and', 'or', 'is', 'import', 'from', 'as', 'class', 'try', 'except', 'finally', 'raise', 'with', 'lambda', 'yield', 'pass', 'break', 'continue', 'None', 'True', 'False', 'self', 'async', 'await', 'global', 'nonlocal', 'print'],
  java: ['public', 'private', 'protected', 'class', 'interface', 'static', 'void', 'int', 'long', 'double', 'float', 'boolean', 'char', 'String', 'new', 'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'import', 'package', 'extends', 'implements', 'try', 'catch', 'finally', 'throw', 'throws', 'null', 'true', 'false', 'this', 'final', 'var', 'func', 'package', 'fn', 'let', 'mut', 'impl', 'struct', 'pub', 'use', 'match', 'const', 'go', 'defer', 'range', 'map', 'chan', 'select'],
  sql: ['select', 'from', 'where', 'and', 'or', 'not', 'insert', 'into', 'values', 'update', 'set', 'delete', 'create', 'table', 'drop', 'alter', 'join', 'left', 'right', 'inner', 'outer', 'on', 'group', 'by', 'order', 'having', 'limit', 'as', 'distinct', 'null', 'primary', 'key', 'foreign', 'references', 'index', 'count', 'sum', 'avg', 'min', 'max', 'asc', 'desc', 'union', 'is', 'like', 'in', 'between'],
  sh: ['if', 'then', 'else', 'fi', 'for', 'do', 'done', 'while', 'case', 'esac', 'function', 'export', 'echo', 'cd', 'sudo', 'npm', 'npx', 'pip', 'git', 'node', 'python', 'python3', 'docker', 'mkdir', 'ls', 'cat', 'rm', 'cp', 'mv'],
  css: [],
};

function family(language: string): string {
  const l = language.toLowerCase();
  if (['js', 'javascript', 'jsx', 'mjs', 'cjs', 'node'].includes(l)) return 'js';
  if (['ts', 'typescript', 'tsx'].includes(l)) return 'ts';
  if (['py', 'python'].includes(l)) return 'py';
  if (['java', 'kotlin', 'kt', 'c', 'cpp', 'c++', 'cs', 'csharp', 'go', 'golang', 'rust', 'rs', 'swift', 'dart', 'php'].includes(l)) return 'java';
  if (['sql', 'mysql', 'postgres', 'postgresql', 'sqlite'].includes(l)) return 'sql';
  if (['sh', 'bash', 'shell', 'zsh', 'console', 'terminal', 'powershell', 'ps1'].includes(l)) return 'sh';
  if (['html', 'xml', 'svg', 'vue', 'svelte'].includes(l)) return 'html';
  if (['css', 'scss', 'sass', 'less'].includes(l)) return 'css';
  if (['json', 'yaml', 'yml', 'toml'].includes(l)) return 'json';
  return 'text';
}

export function highlightLine(line: string, language: string): Token[] {
  const fam = family(language);
  if (fam === 'text') return [{ text: line, kind: 'plain' }];
  if (fam === 'html') return highlightHtml(line);
  const words = new Set(fam === 'ts' ? [...KEYWORDS.js!, ...KEYWORDS.ts!] : KEYWORDS[fam] ?? []);
  const comment = fam === 'py' || fam === 'sh' ? /^#.*/ : fam === 'sql' ? /^--.*/ : fam === 'css' ? /^\/\*.*?(\*\/|$)/ : /^(\/\/.*|\/\*.*?(\*\/|$))/;
  const tokens: Token[] = [];
  let rest = line;
  while (rest.length) {
    let m: RegExpMatchArray | null;
    if ((m = rest.match(comment)) && m.index === 0) { tokens.push({ text: m[0], kind: 'comment' }); rest = rest.slice(m[0].length); continue; }
    if ((m = rest.match(/^(`(?:\\.|[^`])*`?|"(?:\\.|[^"])*"?|'(?:\\.|[^'])*'?)/))) { tokens.push({ text: m[0], kind: 'string' }); rest = rest.slice(m[0].length); continue; }
    if ((m = rest.match(/^\d[\d_.]*(?:e[+-]?\d+)?[a-z]*/i))) { tokens.push({ text: m[0], kind: 'number' }); rest = rest.slice(m[0].length); continue; }
    if (fam === 'json' && (m = rest.match(/^[\w-]+(?=\s*:)/))) { tokens.push({ text: m[0], kind: 'attr' }); rest = rest.slice(m[0].length); continue; }
    if (fam === 'css' && (m = rest.match(/^[a-z-]+(?=\s*:)/))) { tokens.push({ text: m[0], kind: 'attr' }); rest = rest.slice(m[0].length); continue; }
    if ((m = rest.match(/^[A-Za-z_$@][\w$]*/))) {
      const w = m[0];
      const after = rest.slice(w.length);
      const kind: TokenKind = words.has(fam === 'sql' ? w.toLowerCase() : w) ? 'keyword' : /^\s*\(/.test(after) ? 'function' : /^[A-Z][a-z]/.test(w) && fam !== 'sql' ? 'type' : 'plain';
      tokens.push({ text: w, kind });
      rest = after;
      continue;
    }
    if ((m = rest.match(/^\s+/))) { tokens.push({ text: m[0], kind: 'plain' }); rest = rest.slice(m[0].length); continue; }
    tokens.push({ text: rest[0]!, kind: 'punct' });
    rest = rest.slice(1);
  }
  return merge(tokens);
}

function highlightHtml(line: string): Token[] {
  const tokens: Token[] = [];
  const re = /(<\/?)([\w-]+)|([\w-:@]+)(=)("[^"]*"|'[^']*')|(\/?>)|(<!--.*?-->)/g;
  let last = 0;
  for (const m of line.matchAll(re)) {
    if (m.index! > last) tokens.push({ text: line.slice(last, m.index), kind: 'plain' });
    if (m[1]) { tokens.push({ text: m[1], kind: 'punct' }, { text: m[2]!, kind: 'tag' }); }
    else if (m[3]) { tokens.push({ text: m[3], kind: 'attr' }, { text: m[4]!, kind: 'punct' }, { text: m[5]!, kind: 'string' }); }
    else if (m[6]) tokens.push({ text: m[6], kind: 'punct' });
    else if (m[7]) tokens.push({ text: m[7], kind: 'comment' });
    last = m.index! + m[0].length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: 'plain' });
  return merge(tokens);
}

function merge(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const t of tokens) {
    const prev = out.at(-1);
    if (prev && prev.kind === t.kind && (t.kind === 'plain' || t.kind === 'punct')) prev.text += t.text;
    else out.push({ ...t });
  }
  return out;
}

export const THEME: Record<TokenKind, string> = {
  keyword: '#c792ea', string: '#c3e88d', comment: '#697098', number: '#f78c6c', function: '#82aaff', type: '#ffcb6b',
  tag: '#f07178', attr: '#ffcb6b', punct: '#89ddff', plain: '#d6deeb', prompt: '#7cf7ff',
};
