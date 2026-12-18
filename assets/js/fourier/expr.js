import { SAMPLE_COUNT } from './math.js';

const FUNCTIONS = Object.assign(Object.create(null), {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    cot: x => 1 / Math.tan(x),
    sec: x => 1 / Math.cos(x),
    csc: x => 1 / Math.sin(x),
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    atan2: Math.atan2,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    exp: Math.exp,
    ln: Math.log,
    log: Math.log,
    log10: Math.log10,
    log2: Math.log2,
    sqrt: Math.sqrt,
    abs: Math.abs,
    sign: Math.sign,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    min: Math.min,
    max: Math.max,
    mod: modulo,
    pow: Math.pow,
    sinc: x => x === 0 ? 1 : Math.sin(x) / x,
    re: value => reOf(value),
    im: value => imOf(value)
});

const FUNCTION_ALIAS = Object.assign(Object.create(null), {
    arcsin: 'asin', arccos: 'acos', arctan: 'atan', sgn: 'sign',
    log_10: 'log10', log_2: 'log2'
});

const INVERSE = Object.assign(Object.create(null), { sin: 'asin', cos: 'acos', tan: 'atan' });

const ARITY = Object.assign(Object.create(null), { atan2: 2, mod: 2, pow: 2 });

const VARIABLES = new Set(['t', 'T_0', 'f_0', 'omega_0', 'pi', 'e', 'tau', 'j']);

const VARIABLE_ALIAS = Object.assign(Object.create(null), { T0: 'T_0', f0: 'f_0', omega: 'omega_0' });

const TEXT_VARIABLES = Object.assign(Object.create(null), { e: 'e', pi: 'pi', t: 't', j: 'j' });

const ELSE_WORDS = new Set(['otherwise', 'else', 'default']);

const SYMBOLS = Object.assign(Object.create(null), {
    pi: 'pi', tau: 'tau', omega: 'omega',
    cdot: '*', cdotp: '*', times: '*', ast: '*', div: '/',
    bmod: 'mod', pmod: 'mod', mod: 'mod',
    le: '<=', leq: '<=', ge: '>=', geq: '>=', ne: '!=', neq: '!=', eq: '==', lt: '<', gt: '>',
    lfloor: 'lfloor', rfloor: 'rfloor', lceil: 'lceil', rceil: 'rceil'
});

const FUNCTION_COMMANDS = Object.assign(Object.create(null), {
    sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc',
    arcsin: 'asin', arccos: 'acos', arctan: 'atan', asin: 'asin', acos: 'acos', atan: 'atan',
    sinh: 'sinh', cosh: 'cosh', tanh: 'tanh',
    exp: 'exp', ln: 'ln', log: 'log', lg: 'log10',
    abs: 'abs', sgn: 'sign', sign: 'sign',
    floor: 'floor', ceil: 'ceil', round: 'round',
    min: 'min', max: 'max', sinc: 'sinc', atan2: 'atan2',
    Re: 're', Im: 'im', re: 're', im: 'im'
});

const SUBSCRIPT = Object.assign(Object.create(null), {
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
    '₊': '+', '₋': '-', 'ₜ': 't', 'ₑ': 'e', 'ₓ': 'x', 'ₙ': 'n'
});

const SUPERSCRIPT = Object.assign(Object.create(null), {
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
    '⁺': '+', '⁻': '-', 'ⁿ': 'n'
});

const FRACTIONS = Object.assign(Object.create(null), {
    '½': '\\frac{1}{2}', '⅓': '\\frac{1}{3}', '⅔': '\\frac{2}{3}', '¼': '\\frac{1}{4}', '¾': '\\frac{3}{4}',
    '⅕': '\\frac{1}{5}', '⅖': '\\frac{2}{5}', '⅗': '\\frac{3}{5}', '⅘': '\\frac{4}{5}',
    '⅙': '\\frac{1}{6}', '⅚': '\\frac{5}{6}', '⅛': '\\frac{1}{8}', '⅜': '\\frac{3}{8}', '⅝': '\\frac{5}{8}', '⅞': '\\frac{7}{8}'
});

function modulo(a, b) {
    if (!b) return NaN;
    return a - b * Math.floor(a / b);
}

function canonicalFunction(name) {
    return FUNCTION_ALIAS[name] || name;
}

function isFunction(name) {
    return Object.prototype.hasOwnProperty.call(FUNCTIONS, canonicalFunction(name));
}

function canonicalVariable(name) {
    return VARIABLE_ALIAS[name] || name;
}

function displayName(name) {
    if (name === 'pi') return '\\pi';
    if (name === 'tau') return '\\tau';
    if (name === 'omega_0') return '\\omega_0';
    return name;
}

function literalNumber(node) {
    if (node.type === 'num') return node.value;
    if (node.type === 'unary' && node.op === '-' && node.arg.type === 'num') return -node.arg.value;
    return null;
}

function binary(op, left, right) {
    return { type: 'binary', op, left, right };
}

function call(name, args) {
    return { type: 'call', name, args };
}

function stripMathDelimiters(source) {
    const wrappers = [['$$', '$$'], ['\\[', '\\]'], ['\\(', '\\)'], ['$', '$']];
    for (const [open, close] of wrappers) {
        if (source.startsWith(open) && source.endsWith(close) && source.length >= open.length + close.length) {
            return source.slice(open.length, source.length - close.length).trim();
        }
    }
    return source;
}

function replaceScriptRuns(source, alphabet, wrap) {
    let out = '';
    for (let i = 0; i < source.length; i++) {
        if (!Object.prototype.hasOwnProperty.call(alphabet, source[i])) {
            out += source[i];
            continue;
        }
        let body = '';
        while (i < source.length && Object.prototype.hasOwnProperty.call(alphabet, source[i])) body += alphabet[source[i++]];
        i--;
        out += wrap(body);
    }
    return out;
}

function matchDelim(source, start, open, close) {
    if (source[start] !== open) throw new Error(`Expected ${open}`);
    let depth = 0;
    for (let i = start; i < source.length; i++) {
        if (source[i] === '\\') { i++; continue; }
        if (source[i] === open) depth++;
        else if (source[i] === close && --depth === 0) return i + 1;
    }
    throw new Error(`Missing closing ${close}`);
}

function consumeTexAtom(source, index) {
    if (index >= source.length) throw new Error('Missing an argument');
    if (source[index] !== '\\') return index + 1;
    const word = /^\\[A-Za-z]+/.exec(source.slice(index));
    if (!word) return Math.min(source.length, index + 2);
    let next = index + word[0].length;
    if (/^\\(?:c|d|t)?frac$/.test(word[0])) return consumeArg(source, consumeArg(source, next));
    if (word[0] === '\\sqrt') {
        while (source[next] === ' ') next++;
        if (source[next] === '[') next = matchDelim(source, next, '[', ']');
        return consumeArg(source, next);
    }
    return next;
}

function consumeArg(source, index) {
    while (source[index] === ' ') index++;
    if (index >= source.length) throw new Error('Missing an argument');
    if (source[index] === '{') return matchDelim(source, index, '{', '}');
    return consumeTexAtom(source, index);
}

function wrapFracArgs(source) {
    let out = '';
    for (let i = 0; i < source.length;) {
        const match = /^\\(?:c|d|t)?frac(?![A-Za-z])/.exec(source.slice(i));
        if (!match) { out += source[i++]; continue; }
        out += match[0];
        i += match[0].length;
        for (let arg = 0; arg < 2; arg++) {
            while (source[i] === ' ') i++;
            if (source[i] === '{') {
                const end = matchDelim(source, i, '{', '}');
                out += source.slice(i, end);
                i = end;
            } else {
                const end = consumeTexAtom(source, i);
                out += `{${source.slice(i, end)}}`;
                i = end;
            }
        }
    }
    return out;
}

function wrapSqrtArgs(source) {
    let out = '';
    for (let i = 0; i < source.length;) {
        if (source.startsWith('\\sqrt', i) && !/[A-Za-z]/.test(source[i + 5] || '')) {
            out += '\\sqrt';
            i += 5;
            while (source[i] === ' ') i++;
            if (source[i] === '[') {
                const end = matchDelim(source, i, '[', ']');
                out += source.slice(i, end);
                i = end;
                while (source[i] === ' ') i++;
            }
            if (source[i] === '{') {
                const end = matchDelim(source, i, '{', '}');
                out += source.slice(i, end);
                i = end;
            } else {
                const end = consumeTexAtom(source, i);
                out += `{${source.slice(i, end)}}`;
                i = end;
            }
        } else out += source[i++];
    }
    return out;
}

function preprocess(input) {
    if (typeof input !== 'string') throw new Error('Enter a function of t.');
    if (input.length > 4000) throw new Error('That expression is too long.');
    let source = stripMathDelimiters(input.trim());
    if (!source) throw new Error('Enter a function of t.');
    source = replaceScriptRuns(source, SUPERSCRIPT, body => `^{${body}}`);
    source = replaceScriptRuns(source, SUBSCRIPT, body => `_{${body}}`);
    source = source.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, ch => FRACTIONS[ch]);
    source = source.replace(/[·⋅∙×]/g, '*').replace(/÷/g, '/').replace(/[−–—]/g, '-');
    source = source.replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=');
    source = source.replace(/π(?=[A-Za-z])/g, '\\pi ').replace(/π/g, '\\pi');
    source = source.replace(/τ(?=[A-Za-z])/g, '\\tau ').replace(/τ/g, '\\tau');
    source = source.replace(/ω(?=[A-Za-z])/g, '\\omega ').replace(/ω/g, '\\omega');
    // Keep row breaks intact while stripping commands that also start with \.
    const rowBreak = '\uE000';
    source = source.replace(/\\\\/g, rowBreak);
    source = source.replace(/\\(?:left|right)\s*\./g, '');
    source = source.replace(/(^|[^\\])\\(?:big{1,2}|Big{1,2})[lr]?/g, '$1');
    source = source.replace(/\\(?:left|right|middle)/g, '');
    source = source.replace(/\\hspace\*?\{[^}]*\}/g, ' ');
    source = source.replace(/\\(?:qquad|quad)/g, ' ');
    source = source.replace(/\\[,;:! ]/g, ' ');
    source = source.replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle|limits|nolimits)/g, '');
    source = source.replace(/\\\|/g, '|');
    source = source.replace(/\\(?:lvert|rvert|vert|mid)/g, '|');
    source = source.replace(/~/g, ' ');
    source = wrapSqrtArgs(source);
    source = wrapFracArgs(source);
    return source.replaceAll(rowBreak, '\\\\');
}

function lex(source) {
    const tokens = [];
    let i = 0;
    const fail = message => { throw new Error(message); };
    const push = token => tokens.push(token);

    // I_{[a,b]}(t) is the indicator of an interval. Brackets follow set notation.
    function readIndicatorInterval(name) {
        if (name !== 'I' && name !== 'i' && name !== '1') return null;
        if (source[i] !== '_') return null;
        const saved = i;
        i++;
        while (source[i] === ' ') i++;
        if (source[i] !== '{') { i = saved; return null; }
        const end = matchDelim(source, i, '{', '}');
        const inner = source.slice(i + 1, end - 1).trim();
        if (!inner.startsWith('[') && !inner.startsWith('(')) { i = saved; return null; }
        i = end;
        return { type: 'op', op: 'indicator', interval: inner.replace(/;/g, ',') };
    }

    function attachSubscript(name) {
        if (source[i] !== '_') return name;
        i++;
        while (source[i] === ' ') i++;
        let sub = '';
        if (source[i] === '{') {
            const end = matchDelim(source, i, '{', '}');
            sub = source.slice(i + 1, end - 1).replace(/\s+/g, '');
            i = end;
        } else if (/[A-Za-z0-9]/.test(source[i] || '')) sub = source[i++];
        else fail('Expected a subscript such as T_0');
        if (!/^[A-Za-z0-9]+$/.test(sub)) fail('Only simple subscripts such as T_0 are supported');
        return `${name}_${sub}`;
    }

    // jk2 is j*k*2, while sin, T0, and log10 stay whole words.
    function splitJuxtaposition() {
        const rawStart = i;
        while (i < source.length && /[A-Za-z0-9]/.test(source[i])) i++;
        const raw = source.slice(rawStart, i);
        const known = ['arcsin', 'arccos', 'arctan', 'atan2', 'log10', 'log2', 'sqrt', 'floor', 'ceil', 'round',
            'sinh', 'cosh', 'tanh', 'sinc', 'asin', 'acos', 'atan', 'sign', 'exp', 'abs', 'min', 'max', 'mod',
            'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'ln', 'log', 'pi', 'tau', 'T0', 'f0', 'sum', 'Re', 'Im'];
        known.sort((a, b) => b.length - a.length);
        const knownSet = new Set(known);
        const memo = new Map();
        function score(tokens) {
            let penalty = 0;
            for (const token of tokens) {
                if (token.type === 'id' && !knownSet.has(token.name)) penalty += token.name.length === 1 ? 1 : 5;
            }
            return penalty * 100 + tokens.length;
        }
        function segment(start) {
            if (start === raw.length) return [];
            if (memo.has(start)) return memo.get(start);
            let best = null;
            const choose = candidate => {
                if (!candidate) return;
                if (!best || score(candidate) < score(best)) best = candidate;
            };
            if (/[0-9]/.test(raw[start])) {
                let end = start + 1;
                while (end < raw.length && /[0-9]/.test(raw[end])) end++;
                const rest = segment(end);
                if (rest) choose([{ type: 'num', value: Number(raw.slice(start, end)) }, ...rest]);
            } else {
                for (const name of known) {
                    if (!raw.startsWith(name, start)) continue;
                    const rest = segment(start + name.length);
                    if (rest) choose([{ type: 'id', name }, ...rest]);
                }
                if (/[A-Za-z]/.test(raw[start])) {
                    const rest = segment(start + 1);
                    if (rest) choose([{ type: 'id', name: raw[start] }, ...rest]);
                }
            }
            memo.set(start, best);
            return best;
        }
        return segment(0) || [{ type: 'id', name: raw }];
    }

    function readNumber() {
        const start = i;
        if (source[i] === '.') i++;
        while (/[0-9]/.test(source[i] || '')) i++;
        if (source[start] !== '.' && source[i] === '.') {
            i++;
            while (/[0-9]/.test(source[i] || '')) i++;
        }
        if (source[i] === 'e' || source[i] === 'E') {
            let j = i + 1;
            if (source[j] === '+' || source[j] === '-') j++;
            if (/[0-9]/.test(source[j] || '')) {
                i = j;
                while (/[0-9]/.test(source[i] || '')) i++;
            }
        }
        const value = Number(source.slice(start, i));
        if (!Number.isFinite(value)) fail('That number is out of range');
        return value;
    }

    function readGroup() {
        while (source[i] === ' ') i++;
        if (source[i] !== '{') fail('Expected {');
        const end = matchDelim(source, i, '{', '}');
        const content = source.slice(i + 1, end - 1);
        i = end;
        return content;
    }

    while (i < source.length) {
        const ch = source[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === '\\' && source[i + 1] === '\\') { push({ type: 'op', op: '\\\\' }); i += 2; continue; }
        if (ch === '\\') {
            i++;
            if (source[i] === '{' || source[i] === '}' || source[i] === '(' || source[i] === ')' || source[i] === '[' || source[i] === ']') {
                const bracket = { '\\': null, '{': '{', '}': '}', '(': '(', ')': ')', '[': '[', ']': ']' }[source[i]];
                push({ type: 'op', op: bracket });
                i++;
                continue;
            }
            if (source[i] === '%') fail('Percent isn\'t supported');
            const match = /^[A-Za-z]+/.exec(source.slice(i));
            if (!match) fail('Unknown LaTeX command');
            const command = match[0];
            i += command.length;
            if (command === 'begin' || command === 'end') {
                const env = readGroup().replace(/\s+/g, '');
                push({ type: 'op', op: command, env });
                continue;
            }
            if (['text', 'mathrm', 'textrm', 'mathbf', 'mathbb', 'mathit', 'operatorname', 'mbox'].includes(command)) {
                if (source[i] === '*') i++;
                const value = readGroup().replace(/\s+/g, ' ').trim().toLowerCase();
                const indicator = readIndicatorInterval(value);
                if (indicator) { push(indicator); continue; }
                push({ type: 'text', value });
                continue;
            }
            if (command === 'cr') { push({ type: 'op', op: '\\\\' }); continue; }
            if (command === 'sum') { push({ type: 'op', op: 'sum' }); continue; }
            if (['prod', 'int', 'iint', 'iiint', 'oint', 'lim'].includes(command)) {
                fail(`\\${command} isn't supported. Use a closed-form function of t.`);
            }
            if (command === 'over' || command === 'choose') fail('Use \\frac{numerator}{denominator}');
            if (command === 'in') fail('Use inequalities such as 0 \\le t < T_0/2');
            if (command === 'infty' || command === 'infinity') fail('Infinity isn\'t supported');
            if (command === 'frac' || command === 'dfrac' || command === 'tfrac' || command === 'cfrac') {
                push({ type: 'op', op: 'frac' });
                continue;
            }
            if (command === 'sqrt') { push({ type: 'op', op: 'sqrt' }); continue; }
            if (Object.prototype.hasOwnProperty.call(SYMBOLS, command)) {
                const symbol = SYMBOLS[command];
                if (symbol === 'pi' || symbol === 'tau' || symbol === 'omega') push({ type: 'id', name: attachSubscript(symbol) });
                else if (symbol === 'mod' && source[i] === '(') push({ type: 'id', name: 'mod' });
                else push({ type: 'op', op: symbol });
                continue;
            }
            if (Object.prototype.hasOwnProperty.call(FUNCTION_COMMANDS, command)) {
                push({ type: 'id', name: attachSubscript(FUNCTION_COMMANDS[command]) });
                continue;
            }
            fail(`Unknown LaTeX command \\${command}`);
        }
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(source[i + 1] || ''))) {
            const start = i;
            const value = readNumber();
            const indicator = source.slice(start, i) === '1' ? readIndicatorInterval('1') : null;
            if (indicator) { push(indicator); continue; }
            push({ type: 'num', value });
            continue;
        }
        if (/[A-Za-z]/.test(ch)) {
            const parts = splitJuxtaposition();
            for (let part = 0; part < parts.length; part++) {
                const token = parts[part];
                const last = part === parts.length - 1;
                if (!last || token.type !== 'id') { push(token); continue; }
                const indicator = readIndicatorInterval(token.name);
                if (indicator) { push(indicator); continue; }
                if (token.name === 'sum' && source[i] === '_') { push({ type: 'op', op: 'sum' }); continue; }
                push({ type: 'id', name: attachSubscript(token.name) });
            }
            continue;
        }
        const two = source.slice(i, i + 2);
        if (two === '<=' || two === '>=' || two === '==' || two === '!=' || two === '**') {
            push({ type: 'op', op: two === '**' ? '^' : two });
            i += 2;
            continue;
        }
        if ('+-*/^()[]{},|&<>'.includes(ch) || ch === '=') {
            push({ type: 'op', op: ch === '=' ? '==' : ch });
            i++;
            continue;
        }
        if (ch === '_') { push({ type: 'op', op: '_' }); i++; continue; }
        if (ch === '$') fail('Remove the extra $ around the expression');
        fail(`Unexpected "${ch}"`);
    }
    tokens.push({ type: 'eof' });
    return tokens;
}

class Parser {
    constructor(tokens) {
        this.tokens = tokens;
        this.index = 0;
    }

    peek() { return this.tokens[this.index]; }
    next() { return this.tokens[this.index++]; }
    isOp(op) { const token = this.peek(); return token.type === 'op' && token.op === op; }
    isEnd(env) { const token = this.peek(); return token.type === 'op' && token.op === 'end' && token.env === env; }
    isCmp() {
        const token = this.peek();
        return token.type === 'op' && ['<', '>', '<=', '>=', '==', '!='].includes(token.op);
    }
    expectOp(op) {
        if (!this.isOp(op)) throw new Error(op === ')' || op === '}' || op === ']' ? `Expected ${op}` : `Expected ${op === '\\\\' ? '\\\\' : op}`);
        this.next();
    }
    startsAtom() {
        const token = this.peek();
        if (token.type === 'num' || token.type === 'id' || token.type === 'text') return true;
        return token.type === 'op' && ['(', '[', '{', '|', 'frac', 'sqrt', 'begin', 'lfloor', 'lceil', 'indicator', 'sum'].includes(token.op);
    }
    parse() {
        if (this.peek().type === 'eof') throw new Error('Enter a function of t.');
        const node = this.parseSum();
        if (this.isCmp()) throw new Error('Comparisons belong inside \\begin{cases} ... \\end{cases}');
        if (this.isOp('_')) throw new Error('Write subscripts as T_0, without a space before the underscore');
        if (this.peek().type !== 'eof') throw new Error(`Unexpected ${this.describe()} after the expression`);
        return node;
    }
    describe() {
        const token = this.peek();
        if (token.type === 'eof') return 'the end of the expression';
        if (token.type === 'num') return String(token.value);
        if (token.type === 'id') return displayName(token.name);
        if (token.type === 'text') return token.value;
        if (token.op === '\\\\') return '\\\\';
        return token.op;
    }
    parseSum() {
        let left = this.parseProduct();
        while (this.isOp('+') || this.isOp('-')) {
            const op = this.next().op;
            left = binary(op, left, this.parseProduct());
        }
        return left;
    }
    parseProduct() {
        let left = this.parsePower();
        for (;;) {
            if (this.isOp('*') || this.isOp('/') || this.isOp('mod')) {
                const op = this.next().op;
                left = binary(op, left, this.parsePower());
            } else if (this.startsAtom()) left = binary('*', left, this.parsePower());
            else break;
        }
        return left;
    }
    // Power binds tighter than unary minus, so -t^2 is -(t^2).
    parsePower() {
        if (this.isOp('+')) { this.next(); return this.parsePower(); }
        if (this.isOp('-')) { this.next(); return { type: 'unary', op: '-', arg: this.parsePower() }; }
        const base = this.parsePrimary();
        if (!this.isOp('^')) return base;
        this.next();
        return binary('^', base, this.parsePower());
    }
    parsePrimary() {
        const token = this.peek();
        if (token.type === 'num') { this.next(); return { type: 'num', value: token.value }; }
        if (token.type === 'id' || token.type === 'text') return this.parseNamed(token);
        if (this.isOp('(') || this.isOp('[') || this.isOp('{')) return this.parseGroup(this.peek().op);
        if (this.isOp('|')) return this.parseAbs();
        if (this.isOp('frac')) return this.parseFrac();
        if (this.isOp('sqrt')) return this.parseSqrt();
        if (this.isOp('lfloor') || this.isOp('lceil')) return this.parseEnclosure();
        if (this.isOp('indicator')) return this.parseIndicator();
        if (this.isOp('sum')) return this.parseSummation();
        if (this.isOp('begin')) return this.parseCases();
        throw new Error('Expected an expression');
    }
    parseNamed(token) {
        if (token.type === 'text' && ELSE_WORDS.has(token.value)) throw new Error('otherwise belongs in a case condition');
        const written = token.type === 'text' ? token.value : token.name;
        const fn = canonicalFunction(written);
        if (isFunction(fn)) {
            this.next();
            return this.parseCall(fn);
        }
        this.next();
        const name = token.type === 'text' ? TEXT_VARIABLES[written] : canonicalVariable(written);
        if (!name) throw new Error(`Unexpected text "${written}"`);
        return { type: 'var', name };
    }
    parseCall(name) {
        let exponent = null;
        if (this.isOp('^')) {
            this.next();
            exponent = this.parsePower();
            if (literalNumber(exponent) === -1 && INVERSE[name]) {
                name = INVERSE[name];
                exponent = null;
            }
        }
        const node = call(name, this.parseArguments());
        return exponent ? binary('^', node, exponent) : node;
    }
    parseArguments() {
        if (this.isOp('(') || this.isOp('[') || this.isOp('{')) {
            const open = this.peek().op;
            const close = { '(': ')', '[': ']', '{': '}' }[open];
            this.next();
            if (this.isOp(close)) throw new Error('Empty parentheses');
            const args = [this.parseSum()];
            while (this.isOp(',')) {
                this.next();
                if (this.isOp(close)) throw new Error('Missing an argument');
                args.push(this.parseSum());
            }
            this.expectOp(close);
            return args;
        }
        if (!this.startsAtom() && !this.isOp('+') && !this.isOp('-')) throw new Error('Expected a function argument');
        return [this.parseImplicit()];
    }
    parseImplicit() {
        let left = this.parsePower();
        while (this.startsAtom()) left = binary('*', left, this.parsePower());
        return left;
    }
    parseGroup(open) {
        const close = { '(': ')', '[': ']', '{': '}' }[open];
        this.next();
        if (this.isOp(close)) throw new Error('Empty parentheses');
        const node = this.parseSum();
        this.expectOp(close);
        return node;
    }
    parseAbs() {
        this.next();
        const node = this.parseSum();
        if (!this.isOp('|')) throw new Error('Expected a closing |');
        this.next();
        return call('abs', [node]);
    }
    parseFrac() {
        this.next();
        return binary('/', this.parseBraced(), this.parseBraced());
    }
    parseBraced() {
        if (!this.isOp('{')) throw new Error('Expected {');
        return this.parseGroup('{');
    }
    parseSqrt() {
        this.next();
        let degree = null;
        if (this.isOp('[')) {
            this.next();
            degree = this.parseSum();
            this.expectOp(']');
        }
        const radicand = this.parseBraced();
        if (!degree) return call('sqrt', [radicand]);
        return binary('^', radicand, binary('/', { type: 'num', value: 1 }, degree));
    }
    parseEnclosure() {
        const kind = this.next().op === 'lfloor' ? 'floor' : 'ceil';
        const node = this.parseSum();
        const close = kind === 'floor' ? 'rfloor' : 'rceil';
        if (!this.isOp(close)) throw new Error(kind === 'floor' ? 'Expected \\rfloor' : 'Expected \\rceil');
        this.next();
        return call(kind, [node]);
    }
    parseSummation() {
        this.next();
        let index = null;
        let lower = null;
        let upper = null;
        for (let pass = 0; pass < 2; pass++) {
            if (this.isOp('_') && lower === null) {
                this.next();
                const bound = this.parseSumLower();
                index = bound.index;
                lower = bound.expr;
            } else if (this.isOp('^') && upper === null) {
                this.next();
                upper = this.parseLimitExpr();
            } else break;
        }
        if (index === null || lower === null || upper === null) {
            throw new Error('Write both limits, as in \\sum_{k=1}^{5}');
        }
        if (!this.startsAtom() && !this.isOp('+') && !this.isOp('-')) {
            throw new Error('Write the summed terms after the limits');
        }
        return { type: 'sum', index, lower, upper, body: this.parseProduct() };
    }
    parseSumLower() {
        if (!this.isOp('{')) throw new Error('Write both limits, as in \\sum_{k=1}^{5}');
        this.next();
        const token = this.peek();
        if (token.type !== 'id') throw new Error('The sum index should be a name, as in \\sum_{k=1}^{5}');
        const index = canonicalVariable(token.name);
        this.next();
        if (!this.isOp('==')) throw new Error('Write the lower limit as k=1');
        this.next();
        const expr = this.parseSum();
        this.expectOp('}');
        return { index, expr };
    }
    parseLimitExpr() {
        if (!this.isOp('{')) return this.parsePower();
        this.next();
        const expr = this.parseSum();
        this.expectOp('}');
        return expr;
    }
    parseIndicator() {
        const interval = parseInterval(this.next().interval);
        const args = this.parseArguments();
        if (args.length !== 1) throw new Error('The indicator takes one argument, as in I_{[0, T_0/2]}(t)');
        return { type: 'indicator', ...interval, arg: args[0] };
    }
    parseCases() {
        const begin = this.next();
        if (begin.env !== 'cases') throw new Error('Only the cases environment is supported');
        const rows = [];
        while (!this.isEnd('cases')) {
            if (this.isOp('\\\\')) { this.next(); continue; }
            const value = this.parseSum();
            let condition = null;
            if (this.isOp('&')) {
                this.next();
                condition = this.parseCondition();
            }
            rows.push({ value, condition });
            if (this.isOp('\\\\')) this.next();
            else if (!this.isEnd('cases')) throw new Error('Expected \\\\ between cases');
        }
        const end = this.next();
        if (end.env !== 'cases') throw new Error('Expected \\end{cases}');
        if (!rows.length) throw new Error('The cases environment is empty');
        return { type: 'cases', rows };
    }
    isElseWord() {
        const token = this.peek();
        return (token.type === 'text' && ELSE_WORDS.has(token.value)) || (token.type === 'id' && ELSE_WORDS.has(token.name));
    }
    parseCondition() {
        if (this.isElseWord()) { this.next(); return { type: 'else' }; }
        const cmps = [];
        let left = this.parseSum();
        if (!this.isCmp()) throw new Error('Expected a comparison such as t < T_0/2');
        while (this.isCmp()) {
            const op = this.next().op;
            const right = this.parseSum();
            cmps.push({ op, left, right });
            left = right;
        }
        return { type: 'chain', cmps };
    }
}

function parseInterval(interval) {
    const parser = new Parser(lex(interval));
    const open = parser.peek();
    if (open.type !== 'op' || (open.op !== '[' && open.op !== '(')) {
        throw new Error('Expected an interval such as [0, T_0/2]');
    }
    const lowerInclusive = open.op === '[';
    parser.next();
    const lower = parser.parseSum();
    if (!parser.isOp(',')) throw new Error('Expected a comma between the interval endpoints');
    parser.next();
    const upper = parser.parseSum();
    const close = parser.peek();
    if (close.type !== 'op' || (close.op !== ']' && close.op !== ')')) {
        throw new Error('Expected ] or ) to close the interval');
    }
    parser.next();
    if (parser.peek().type !== 'eof') throw new Error(`Unexpected ${parser.describe()} in the interval`);
    return { lowerInclusive, upperInclusive: close.op === ']', lower, upper };
}

function validate(node, locals) {
    const scope = locals || new Set();
    switch (node.type) {
        case 'num': return;
        case 'var':
            if (scope.has(node.name) || VARIABLES.has(node.name)) return;
            throw new Error(`Unknown variable ${displayName(node.name)}. Use t, T_0, f_0, \\omega_0, \\pi, j, or e.`);
        case 'unary': validate(node.arg, scope); return;
        case 'binary': validate(node.left, scope); validate(node.right, scope); return;
        case 'indicator':
            validate(node.lower, scope);
            validate(node.upper, scope);
            validate(node.arg, scope);
            return;
        case 'sum':
            if (VARIABLES.has(node.index)) throw new Error(`Choose a sum index other than ${displayName(node.index)}`);
            validate(node.lower, scope);
            validate(node.upper, scope);
            validate(node.body, new Set(scope).add(node.index));
            return;
        case 'call': {
            if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, node.name)) throw new Error(`Unknown function ${node.name}`);
            const expected = Object.prototype.hasOwnProperty.call(ARITY, node.name) ? ARITY[node.name]
                : (node.name === 'min' || node.name === 'max') ? null : 1;
            if (expected === null && node.args.length < 1) throw new Error(`${node.name} needs at least one argument`);
            if (typeof expected === 'number' && node.args.length !== expected) {
                throw new Error(`${node.name} takes ${expected} argument${expected === 1 ? '' : 's'}`);
            }
            node.args.forEach(arg => validate(arg, scope));
            return;
        }
        case 'cases':
            node.rows.forEach((row, index) => {
                validate(row.value, scope);
                const unconditional = !row.condition || row.condition.type === 'else';
                if (unconditional && index !== node.rows.length - 1) throw new Error('The otherwise case has to be last');
                if (row.condition && row.condition.type === 'chain') {
                    row.condition.cmps.forEach(cmp => { validate(cmp.left, scope); validate(cmp.right, scope); });
                }
            });
            return;
        default: throw new Error('Invalid expression');
    }
}

function environment(t, period) {
    const T_0 = period;
    const f_0 = 1 / period;
    return Object.assign(Object.create(null), {
        t, T_0, f_0,
        omega_0: 2 * Math.PI * f_0,
        pi: Math.PI,
        e: Math.E,
        tau: 2 * Math.PI,
        j: IMAGINARY_UNIT
    });
}

const IMAGINARY_UNIT = Object.freeze({ re: 0, im: 1 });
const MAX_SUM_TERMS = 10000;

function reOf(value) {
    if (typeof value === 'number') return value;
    if (value && typeof value === 'object') return value.re;
    return NaN;
}

function imOf(value) {
    if (typeof value === 'number') return 0;
    if (value && typeof value === 'object') return value.im;
    return NaN;
}

function asComplex(re, im) {
    if (!Number.isFinite(re) || !Number.isFinite(im)) return NaN;
    return im === 0 ? re : { re, im };
}

// Tiny imaginary leftovers from exp(j pi) and similar identities count as real.
function realNumber(value) {
    if (typeof value === 'number') return value;
    if (!value || typeof value !== 'object' || !Number.isFinite(value.re) || !Number.isFinite(value.im)) return null;
    if (Math.abs(value.im) <= 1e-8 * Math.max(1, Math.abs(value.re))) return value.re;
    return null;
}

// A purely real or purely imaginary value is a waveform. A mix of both is not.
function plottableValue(value) {
    const real = realNumber(value);
    if (real !== null) return real;
    if (!value || typeof value !== 'object' || !Number.isFinite(value.re) || !Number.isFinite(value.im)) return null;
    const scale = Math.max(1, Math.abs(value.re), Math.abs(value.im));
    if (Math.abs(value.re) <= 1e-8 * scale) return value.im;
    return null;
}

function asInteger(value) {
    const real = realNumber(value);
    if (real === null || !Number.isFinite(real)) return null;
    const rounded = Math.round(real);
    return Math.abs(real - rounded) <= 1e-8 ? rounded : null;
}

function cadd(a, b) { return asComplex(reOf(a) + reOf(b), imOf(a) + imOf(b)); }
function csub(a, b) { return asComplex(reOf(a) - reOf(b), imOf(a) - imOf(b)); }
function cneg(value) { return asComplex(-reOf(value), -imOf(value)); }

function cmul(a, b) {
    const ar = reOf(a);
    const ai = imOf(a);
    const br = reOf(b);
    const bi = imOf(b);
    return asComplex(ar * br - ai * bi, ar * bi + ai * br);
}

function cdiv(a, b) {
    const ar = reOf(a);
    const ai = imOf(a);
    const br = reOf(b);
    const bi = imOf(b);
    const denom = br * br + bi * bi;
    if (denom === 0) return NaN;
    return asComplex((ar * br + ai * bi) / denom, (ai * br - ar * bi) / denom);
}

function cexp(value) {
    if (typeof value === 'number') return Math.exp(value);
    const scale = Math.exp(reOf(value));
    return asComplex(scale * Math.cos(imOf(value)), scale * Math.sin(imOf(value)));
}

function clog(value) {
    const x = reOf(value);
    const y = imOf(value);
    if (y === 0) return x > 0 ? Math.log(x) : NaN;
    const radius = Math.hypot(x, y);
    if (radius === 0) return NaN;
    return asComplex(Math.log(radius), Math.atan2(y, x));
}

function ipow(base, exponent) {
    if (exponent === 0) return 1;
    if (exponent < 0) return cdiv(1, ipow(base, -exponent));
    let result = 1;
    let factor = base;
    let n = exponent;
    while (n > 0) {
        if (n % 2) result = cmul(result, factor);
        n = Math.floor(n / 2);
        if (n) factor = cmul(factor, factor);
    }
    return result;
}

function cpow(base, exponent) {
    if (typeof base === 'number' && typeof exponent === 'number') return Math.pow(base, exponent);
    const imagExp = imOf(exponent);
    const realExp = reOf(exponent);
    if (imagExp === 0 && Number.isInteger(realExp) && Math.abs(realExp) <= 10000) return ipow(base, realExp);
    return cexp(cmul(exponent, clog(base)));
}

function csin(value) {
    if (typeof value === 'number') return Math.sin(value);
    const x = reOf(value);
    const y = imOf(value);
    return asComplex(Math.sin(x) * Math.cosh(y), Math.cos(x) * Math.sinh(y));
}

function ccos(value) {
    if (typeof value === 'number') return Math.cos(value);
    const x = reOf(value);
    const y = imOf(value);
    return asComplex(Math.cos(x) * Math.cosh(y), -Math.sin(x) * Math.sinh(y));
}

function csinh(value) {
    if (typeof value === 'number') return Math.sinh(value);
    const x = reOf(value);
    const y = imOf(value);
    return asComplex(Math.sinh(x) * Math.cos(y), Math.cosh(x) * Math.sin(y));
}

function ccosh(value) {
    if (typeof value === 'number') return Math.cosh(value);
    const x = reOf(value);
    const y = imOf(value);
    return asComplex(Math.cosh(x) * Math.cos(y), Math.sinh(x) * Math.sin(y));
}

const COMPLEX_FUNCTIONS = Object.assign(Object.create(null), {
    sin: csin,
    cos: ccos,
    tan: value => typeof value === 'number' ? Math.tan(value) : cdiv(csin(value), ccos(value)),
    sinh: csinh,
    cosh: ccosh,
    tanh: value => typeof value === 'number' ? Math.tanh(value) : cdiv(csinh(value), ccosh(value)),
    exp: cexp,
    ln: clog,
    log: clog,
    log10: value => typeof value === 'number' ? Math.log10(value) : cdiv(clog(value), Math.LN10),
    log2: value => typeof value === 'number' ? Math.log2(value) : cdiv(clog(value), Math.LN2),
    sqrt: value => typeof value === 'number' ? Math.sqrt(value) : cpow(value, 0.5),
    abs: value => Math.hypot(reOf(value), imOf(value)),
    re: value => reOf(value),
    im: value => imOf(value)
});

function isFiniteValue(value) {
    if (typeof value === 'number') return Number.isFinite(value);
    return !!value && typeof value === 'object' && Number.isFinite(value.re) && Number.isFinite(value.im);
}

function valueDistance(a, b) {
    return Math.hypot(reOf(a) - reOf(b), imOf(a) - imOf(b));
}

// Average f(x+ε) and f(x-ε) as ε shrinks. That is the principal-value limit,
// and it agrees with L'Hôpital when a quotient is an indeterminate 0/0 or ∞/∞.
function principalValues(sampleAt) {
    const averages = [];
    for (const eps of [1e-2, 1e-3, 1e-4, 1e-5, 1e-6]) {
        let plus;
        let minus;
        try {
            plus = sampleAt(eps);
            minus = sampleAt(-eps);
        } catch { continue; }
        if (!isFiniteValue(plus) || !isFiniteValue(minus)) continue;
        averages.push(cdiv(cadd(plus, minus), 2));
    }
    if (averages.length < 3) return null;
    const last = averages[averages.length - 1];
    const previous = averages[averages.length - 2];
    const earlier = averages[averages.length - 3];
    const step = valueDistance(last, previous);
    const previousStep = valueDistance(previous, earlier);
    const scale = Math.max(1, Math.hypot(reOf(last), imOf(last)));
    if (step <= 1e-3 * scale && step <= previousStep * 2 + 1e-9) return last;
    return null;
}

function perturbLimit(sampleAt, scale) {
    return principalValues(offset => sampleAt(offset * scale));
}

function evaluateAtIndex(node, env, index) {
    const local = Object.create(null);
    for (const key in env) local[key] = env[key];
    local[node.index] = index;
    return evaluate(node.body, local);
}

function lhopital(body, env, indexName, k0) {
    let sign = 1;
    let node = body;
    while (node.type === 'unary' && node.op === '-') {
        sign *= -1;
        node = node.arg;
    }
    if (node.type !== 'binary' || node.op !== '/') return null;
    const at = (k, child) => {
        const local = Object.create(null);
        for (const key in env) local[key] = env[key];
        local[indexName] = k;
        return evaluate(child, local);
    };
    let originNum;
    let originDen;
    try {
        originNum = at(k0, node.left);
        originDen = at(k0, node.right);
    } catch { return null; }
    const gone = value => !isFiniteValue(value) || Math.hypot(reOf(value), imOf(value)) <= 1e-8;
    if (!gone(originNum) || !gone(originDen)) return null;
    const ratio = principalValues(eps => cdiv(
        csub(at(k0 + eps, node.left), at(k0 - eps, node.left)),
        csub(at(k0 + eps, node.right), at(k0 - eps, node.right))
    ));
    if (ratio === null) return null;
    return sign < 0 ? cneg(ratio) : ratio;
}

function singularTerm(node, env, index) {
    const direct = principalValues(eps => evaluateAtIndex(node, env, index + eps));
    if (direct !== null) return direct;
    return lhopital(node.body, env, node.index, index);
}

function comparisonHolds(chain, env) {
    for (const cmp of chain.cmps) {
        const left = realNumber(evaluate(cmp.left, env));
        const right = realNumber(evaluate(cmp.right, env));
        if (left === null || right === null) throw new Error('Comparisons need real numbers');
        if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
        const holds = cmp.op === '<' ? left < right
            : cmp.op === '>' ? left > right
            : cmp.op === '<=' ? left <= right
            : cmp.op === '>=' ? left >= right
            : cmp.op === '==' ? left === right
            : left !== right;
        if (!holds) return false;
    }
    return true;
}

function evaluate(node, env) {
    switch (node.type) {
        case 'num': return node.value;
        case 'var': return env[node.name];
        case 'unary': return cneg(evaluate(node.arg, env));
        case 'binary': {
            const left = evaluate(node.left, env);
            const right = evaluate(node.right, env);
            if (node.op === '+') return cadd(left, right);
            if (node.op === '-') return csub(left, right);
            if (node.op === '*') return cmul(left, right);
            if (node.op === '/') return cdiv(left, right);
            if (node.op === '^') return cpow(left, right);
            if (node.op === 'mod') return typeof left === 'number' && typeof right === 'number' ? modulo(left, right) : NaN;
            return NaN;
        }
        case 'call': {
            const args = node.args.map(arg => evaluate(arg, env));
            if (node.name === 're') return reOf(args[0]);
            if (node.name === 'im') return imOf(args[0]);
            if (args.every(arg => typeof arg === 'number')) return FUNCTIONS[node.name](...args);
            const complex = COMPLEX_FUNCTIONS[node.name];
            return complex ? complex(...args) : NaN;
        }
        case 'sum': {
            const lower = asInteger(evaluate(node.lower, env));
            const upper = asInteger(evaluate(node.upper, env));
            if (lower === null || upper === null) throw new Error('Sum limits have to be integers');
            if (upper < lower) return 0;
            if (upper - lower + 1 > MAX_SUM_TERMS) throw new Error('That sum has too many terms');
            let total = 0;
            for (let index = lower; index <= upper; index++) {
                let term;
                try { term = evaluateAtIndex(node, env, index); }
                catch { term = NaN; }
                if (!isFiniteValue(term)) {
                    term = singularTerm(node, env, index);
                    if (!isFiniteValue(term)) throw new Error(`This sum is undefined at ${node.index} = ${index}`);
                }
                total = cadd(total, term);
            }
            return total;
        }
        case 'indicator': {
            const value = realNumber(evaluate(node.arg, env));
            const lower = realNumber(evaluate(node.lower, env));
            const upper = realNumber(evaluate(node.upper, env));
            if (value === null || lower === null || upper === null
                || !Number.isFinite(value) || !Number.isFinite(lower) || !Number.isFinite(upper)) return NaN;
            const above = node.lowerInclusive ? value >= lower : value > lower;
            const below = node.upperInclusive ? value <= upper : value < upper;
            return above && below ? 1 : 0;
        }
        case 'cases':
            for (const row of node.rows) {
                if (!row.condition || row.condition.type === 'else' || comparisonHolds(row.condition, env)) return evaluate(row.value, env);
            }
            return NaN;
        default: return NaN;
    }
}

function formatTime(t) {
    if (t === 0) return '0';
    if (Math.abs(t) < 0.001 || Math.abs(t) >= 10000) return t.toExponential(3);
    return String(Number(t.toPrecision(4)));
}

export function compileExpression(source) {
    const ast = new Parser(lex(preprocess(source))).parse();
    validate(ast);
    return (t, period) => evaluate(ast, environment(t, period));
}

// One period is [0, T_0). The sample at the right edge is not taken, and the
// drawing repeats, so a non-periodic expression is cut off and made periodic.
export function sampleExpression(source, period, count = SAMPLE_COUNT) {
    if (!(period > 0) || !Number.isFinite(period)) throw new Error('The period has to be positive.');
    const evaluateAt = compileExpression(source);
    const samples = new Float64Array(count);
    for (let n = 0; n < count; n++) {
        const t = period * n / count;
        let raw;
        try { raw = evaluateAt(t, period); }
        catch (error) { throw new Error(error.message); }
        if (!isFiniteValue(raw)) raw = perturbLimit(offset => evaluateAt(t + offset, period), period);
        if (!isFiniteValue(raw)) {
            throw new Error(`This expression is undefined at t = ${formatTime(t)}. It is sampled on [0, T_0) and then repeated.`);
        }
        const value = plottableValue(raw);
        if (value === null) {
            throw new Error(`This expression is complex at t = ${formatTime(t)}. Use \\Re or \\Im for the real or imaginary part.`);
        }
        samples[n] = value;
    }
    return samples;
}
