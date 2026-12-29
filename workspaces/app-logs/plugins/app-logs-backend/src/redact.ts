import type { AppLogsSettings } from './config';

export const EMAIL = '[email]';
export const ADDRESS = '[address]';
export const USER = '[user]';
export const SECRET = '[secret]';

const MAX_DEPTH = 12;
const MAX_KNOWN_NAMES = 1_000;

const ESC = String.fromCharCode(27);
const ANSI = new RegExp(`${ESC}(?:\\[[0-?]*[ -/]*[@-~]|[@-Z\\\\-_])`, 'g');
/** Control, zero-width, direction and tag characters, which can hide text from a person. */
const INVISIBLE =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]|\udb40[\udc00-\udfff]/g;

/** How the name of a field that holds a credential ends. */
const SECRET_NAMES =
  'passw(?:or)?ds?|passphrase|pwd|secrets?|token|(?:api|access|private|account|secret|shared|encryption|signing)[_-]?keys?|sess(?:ion)?[_-]?id|credentials?|(?<![a-z])pass';
/** What may follow such a name, as in `passwordConfirmation` and `DB_PASSWORD_PROD`. */
const NAME_ENDING =
  '(?:[_-]?(?:confirm(?:ation)?|repeat|old|new|current|hash|prod(?:uction)?|staging|test|dev|[0-9]))?';
const MAX_NAME = 100;
const ADDRESS_KEY =
  /^(?:remote_?(?:ip|addr|address)|client_?ip|x-(?:forwarded-for|real-ip))$/i;
/** The words of a sentence about a credential, such as "password is required". Any other word may be part of one. */
const MESSAGE_WORD =
  /^(?:\d{1,3}|an?|the|in|of|to|be|at|or|and|than|least|most|more|less|long|short|length|valid|matche?s?|character(?:e?s)?|chars|provided|given|found|set|required|missing|invalid|expired|malformed|unknown|denied|disabled|empty|incorrect|wrong|mismatch|failed|must|is|was|are|not|no|has|have|should|cannot|could|too|undefined|null|none|nil|jwt|true|false)$/i;

/** The app already hid the value. */
const HIDDEN_BEFORE =
  /^[<[({]{0,2}(?:\*{2,}|redacted|masked|hidden|filtered|removed)[\])}>]{0,2}$/i;

const HEADERS_KEY = /headers$/i;
/** `{ "name": "password", "value": "..." }` */
const PAIR_NAME = /^(?:key|name|header|field)$/i;

/**
 * Strangers can write into a log, so no rule may take long on a hostile line:
 * each one starts only where a word starts, or repeats a bounded number of times.
 */
const CREDENTIALS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /(?<![\w-])eyJ[\w-]{8,}(?:\.[\w-]*){1,4}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /\b(?:gh[pousr]_|github_pat_|gl(?:pat|dt|rt|ptt|cbt|oas|soat|ft|imt|agent)-|glsa_|xox[abeprs]-|sk-|[rs]k_(?:live|test)_|npm_|hf_|whsec_|shpat_|dop_v1_|AIza|ya29\.)[\w.-]{16,}/g,
  /(?<=\bhooks\.slack\.com\/services\/)[\w/]{10,}/g,
  /(?<=\b(?:Bearer|Basic)\s{1,5})(?:[\w.~+/=-]{20,}|(?=[A-Za-z-]*[\d=+/._~])[\w.~+/=-]{8,})/gi,
  /(?<=\s--(?:password|token|secret|api-key)\s)[^\s"'-][^\s"']*/gi,
];
/** A port after the name of a host is no password. */
const URL_PASSWORD =
  /((?<![a-z0-9+.-])[a-z][a-z0-9+.-]{0,30}:\/\/[^\s:/@"'[]{0,200}:)(?!\d{1,5}(?:[/?#,;)\]}]|$))[^\s"']{1,200}@/gi;
/** Parameters of a sign-in or of a signed address. People type others with the same names. */
const URL_PARAMETER =
  /([?&;](?:code|state|sig|key|[\w-]{0,40}signature)=)[^&\s"'\\]+/gi;
const COOKIES =
  /(\b(?:set-)?cookie\\?["']?\s{0,5}[:=]\s{0,5})(\[[^\]\r\n]{1,4000}|\\?["'][^"'\r\n]{1,4000}|(?=[^\r\n]{0,300}=)[^\r\n"']+)/gi;
const QUOTED_AUTHORIZATION =
  /(\bauthorization\\?["']?\s{0,5}(?:=>|[:=])\s{0,5}(?:\[\s{0,3})?(\\?["'`]))((?:(?!\2)(?:\\.|[^\\\r\n]))+)/gi;
/** A scheme, such as Bearer, is a word that no comma ends. The credential goes up to the next space. */
const AUTHORIZATION =
  /(\bauthorization\\?["']?\s{0,5}(?:=>|[:=])\s{0,5})(?!(?:\[\s{0,3})?\\?["'`])((?:\S{0,40}[^\s,;] )?\S+)/gi;
/** An empty value, and the end or the start of what holds it. */
const NO_VALUE = /(?<![()[\]{},;&])[()[\]{},;&]+(?=\s|$)/y;
const SPACE = /\s/g;
/** `token: 401 Unauthorized` says how a call ended. */
const STATUS = /^[1-5]\d\d$/;
/** `pageToken` says where the next page of a list starts. It is masked, and it is no leak. */
const PLACE_IN_A_LIST =
  /(?:page|next|continuation|continue|sync)[_-]?token\W*$/i;
const EMAIL_RULE =
  /(?<![A-Za-z0-9._+-])[A-Za-z0-9._+-]+(?:@|%(?:25)*40)(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g;

export interface Found {
  secrets: number;
  /** The secrets that whoever wrote the line gave away, and not a parameter that a visitor typed. */
  leaks: number;
  /** Addresses, and the values of the platform's own patterns. */
  personal: number;
}

/** Cleans what a person and a model will read: no escape codes, credentials or personal data that a pattern can find. */
export interface Redactor {
  text(raw: string, found: Found): string;
  /** The same for a parsed JSON value, where the name of a field also says what it holds. */
  value(raw: unknown, found: Found): unknown;
}

export function nothingFound(): Found {
  return { secrets: 0, leaks: 0, personal: 0 };
}

export function createRedactor(
  settings: Pick<AppLogsSettings, 'redact' | 'secretNames' | 'messageWords'>,
): Redactor {
  const own = settings.redact.map(
    rule => [new RegExp(rule.pattern, 'g'), `[${rule.name}]`] as const,
  );
  const cleanNames = new Set<string>();
  const secretName = `(?:${[SECRET_NAMES, ...settings.secretNames].join(
    '|',
  )})${NAME_ENDING}`;
  const secretKey = new RegExp(
    `(?:${secretName}|authorization|cookie|connect\\.sid)$`,
    'i',
  );
  const named = `(?<![\\w.-])[\\w.-]{0,${MAX_NAME}}?${secretName}\\\\?["']?\\s{0,5}(?:=>|=(?!>)|:)\\s{0,5}`;
  const quoted = new RegExp(
    `(${named}(?:\\[\\s{0,3})?)(\\\\?["'\`])((?:(?!\\2)(?:\\\\.|[^\\\\\\r\\n]))+)`,
    'gi',
  );
  const element = new RegExp(
    `(<(?:\\w{1,40}:)?[\\w.-]{0,40}?${secretName}(?:\\s[^<>]{0,300})?>)([^<]+)`,
    'gi',
  );
  /** The value may start with anything but a quote. What a quote holds has a rule of its own. */
  const assigned = new RegExp(
    `(${named})(?!(?:\\[\\s{0,3})?\\\\?["'\`])(\\S[^\\s,;"'\`&\\\\]*)`,
    'gi',
  );
  const words = new Set(settings.messageWords.map(lowerCase));

  const isSecretName = (name: unknown): boolean =>
    typeof name === 'string' && name.length <= MAX_NAME && secretKey.test(name);

  /** True for "required" and "must have 8 characters", which often follow the name of a secret. */
  const isMessage = (said: string): boolean =>
    said.length <= 200 &&
    said
      .trim()
      .split(/\s+/)
      .map(part => part.replace(/(?<![.,:;!])[.,:;!]+$/, ''))
      .every(part => MESSAGE_WORD.test(part) || words.has(lowerCase(part)));

  /** Hides what the patterns of the configuration name. */
  const hideOwn = (raw: string, found: Found): string =>
    own.reduce(
      (clean, [rule, replacement]) =>
        clean.replace(rule, () => {
          found.personal += 1;
          return replacement;
        }),
      raw,
    );

  const text = (raw: string, found: Found): string => {
    const hide = (leak: boolean) => {
      found.secrets += 1;
      found.leaks += leak ? 1 : 0;
      return SECRET;
    };
    /** What to write for the value that follows the name of a secret. */
    const masked = (name: string, written: string, isQuoted: boolean) => {
      if (!written || written.includes(SECRET) || HIDDEN_BEFORE.test(written)) {
        return written;
      }
      const isAssigned = /=>?\s*$/.test(name);
      const said = STATUS.test(written) || isMessage(written);
      // One word alone may be the secret itself, and a sentence is about it.
      if (said && (isQuoted ? /\s/.test(written.trim()) : !isAssigned)) {
        return written;
      }
      const sure = isQuoted || isAssigned || /\d/.test(written);
      return hide(sure && !said && !PLACE_IN_A_LIST.test(name));
    };
    /**
     * Hides all that an authorization holds, because punctuation may be a part
     * of a credential. After a message such as `false`, the rest is not of it.
     */
    const hideAuthorization = (
      match: string,
      name: string,
      written: string,
    ) => {
      const [start] = /^[^\s,;"'`\\}]*(?: [^\s,;"'`\\}]+)?/.exec(written)!;
      if (!written.includes(SECRET)) {
        if (!/\w/.test(start) || masked(name, start, false) !== SECRET) {
          return match;
        }
        if (isMessage(start)) {
          return `${name}${SECRET}${written.slice(start.length)}`;
        }
      }
      const end = /(?<![)\]}])[)\]}]+$/.exec(written.split(SECRET).pop()!);
      return `${name}${SECRET}${end ? end[0] : ''}`;
    };
    /**
     * Nothing says where a value with no quotes ends. It is hidden up to the next
     * space, because what comes after often says what went wrong.
     */
    const hideAssigned = (line: string) => {
      let done = '';
      let end = 0;
      for (const { index, 1: name, 2: first } of line.matchAll(assigned)) {
        const start = index + name.length;
        NO_VALUE.lastIndex = start;
        if (start < end || NO_VALUE.test(line)) {
          continue;
        }
        const [bare] = first.split(/(?<![)\]}])[)\]}]+$/, 1);
        // What another rule hid is counted already.
        if (
          first.includes(SECRET) ||
          masked(name, bare || first, false) === SECRET
        ) {
          done += `${line.slice(end, start)}${SECRET}`;
          SPACE.lastIndex = start;
          end = SPACE.exec(line)?.index ?? line.length;
        }
      }
      return done + line.slice(end);
    };
    let clean = raw.replace(ANSI, '').replace(INVISIBLE, ' ');
    for (const rule of CREDENTIALS) {
      clean = clean.replace(rule, () => hide(true));
    }
    clean = clean
      .replace(URL_PASSWORD, (_match, start) => `${start}${hide(true)}@`)
      .replace(URL_PARAMETER, (_match, start) => `${start}${hide(false)}`)
      .replace(COOKIES, (_match, name) => `${name}${hide(false)}`)
      .replace(QUOTED_AUTHORIZATION, (match, name, _quote, written) =>
        hideAuthorization(match, name, written),
      )
      .replace(AUTHORIZATION, hideAuthorization)
      .replace(
        quoted,
        (_match, name, quote, written) =>
          `${name}${quote}${masked(name, written, true)}`,
      )
      .replace(
        element,
        (_match, name, written) => `${name}${masked(name, written, true)}`,
      );
    clean = hideAssigned(clean).replace(EMAIL_RULE, () => {
      found.personal += 1;
      return EMAIL;
    });
    return hideOwn(clean, found);
  };

  const nameOf = (key: string, found: Found): string => {
    if (cleanNames.has(key)) {
      return key;
    }
    const clean = text(key, found);
    if (clean === key && cleanNames.size < MAX_KNOWN_NAMES) {
      cleanNames.add(key);
    }
    return clean;
  };

  const value = (
    raw: unknown,
    found: Found,
    secret = false,
    depth = 0,
    inHeaders = false,
  ): unknown => {
    if (typeof raw === 'string' || (secret && typeof raw === 'number')) {
      const written = String(raw).trim();
      const said = isMessage(written);
      // One word alone may be the password itself, and a sentence is about it.
      if (
        !secret ||
        !written ||
        HIDDEN_BEFORE.test(written) ||
        (said && /\s/.test(written))
      ) {
        return text(String(raw), found);
      }
      found.secrets += 1;
      // A bare number is more often a count, such as the tokens of a model,
      // and a word such as "expired" is more often a message.
      found.leaks += typeof raw === 'number' || said ? 0 : 1;
      return SECRET;
    }
    if (typeof raw === 'number') {
      const written = String(raw);
      const clean = hideOwn(written, found);
      return clean === written ? raw : clean;
    }
    if (typeof raw !== 'object' || raw === null) {
      return raw;
    }
    if (depth >= MAX_DEPTH) {
      return '[cut]';
    }
    if (Array.isArray(raw)) {
      // Some libraries write the headers of a request as a list of names and values.
      return raw.map((item, index) =>
        value(
          item,
          found,
          secret || (inHeaders && isSecretName(raw[index - 1])),
          depth + 1,
          inHeaders,
        ),
      );
    }
    const entries = Object.entries(raw);
    const isNamedSecret = entries.some(
      ([key, item]) => PAIR_NAME.test(key) && isSecretName(item),
    );
    return Object.fromEntries(
      entries.map(([key, item]) => {
        // Caddy writes each header as a list.
        if (
          ADDRESS_KEY.test(key) &&
          (typeof item === 'string' || Array.isArray(item))
        ) {
          found.personal += 1;
          return [key, ADDRESS];
        }
        return [
          nameOf(key, found),
          value(
            item,
            found,
            secret ||
              secretKey.test(key) ||
              (isNamedSecret && lowerCase(key) === 'value'),
            depth + 1,
            HEADERS_KEY.test(key),
          ),
        ];
      }),
    );
  };

  return { text, value: (raw, found) => value(raw, found) };
}

function lowerCase(text: string): string {
  return text.toLocaleLowerCase('en-US');
}
