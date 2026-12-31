import {
  Document,
  isMap,
  isSeq,
  LineCounter,
  parseDocument,
  visit,
  type YAMLMap,
  type YAMLSeq,
} from 'yaml';
import { ConfigFormatError } from '../errors/ConfigFormatError';
import type { JsonValue } from '@backstage/types';

export function validateConfigurationFormat(
  doc: Document,
): asserts doc is Document & {
  contents: YAMLMap<string, JsonValue>;
} {
  if (!isMap(doc.contents)) {
    throw new ConfigFormatError(
      'Invalid installation configuration, expected a map',
    );
  }

  const plugins = doc.get('plugins');

  if (!isSeq(plugins))
    throw new ConfigFormatError(
      "Invalid installation configuration, 'plugins' field must be a list",
    );
  const packageNames = new Set<string>();
  for (const item of plugins.items) {
    validatePackageFormat(item);
    const packageName = item.get('package') as string;
    if (packageNames.has(packageName)) {
      throw new ConfigFormatError(
        `Invalid installation configuration, package '${packageName}' is listed more than once`,
      );
    }
    packageNames.add(packageName);
  }
}

export function validatePackageFormat(
  item: unknown,
  packageName?: string,
): asserts item is YAMLMap<string, JsonValue> {
  if (!isMap(item)) {
    throw new ConfigFormatError(
      'Invalid installation configuration, package item must be a map',
    );
  }

  const packageToValidate = item.get('package');
  if (
    typeof packageToValidate !== 'string' ||
    packageToValidate.trim() === ''
  ) {
    throw new ConfigFormatError(
      "Invalid installation configuration, 'package' field in package item must be a non-empty string",
    );
  }

  const disabled = item.get('disabled');
  if (disabled && typeof disabled !== 'boolean') {
    throw new ConfigFormatError(
      "Invalid installation configuration, optional 'disabled' field in package item must be a boolean",
    );
  }

  const pluginConfig = item.get('pluginConfig');
  if (pluginConfig && !isMap(pluginConfig)) {
    throw new ConfigFormatError(
      "Invalid installation configuration, optional 'pluginConfig' field in package item must be a map",
    );
  }

  const integrity = item.get('integrity');
  if (integrity && (typeof integrity !== 'string' || integrity.trim() === '')) {
    throw new ConfigFormatError(
      "Invalid installation configuration, optional 'integrity' field in package item must be a non-empty string",
    );
  }

  if (packageName && packageToValidate !== packageName) {
    throw new ConfigFormatError(
      `Invalid installation configuration, 'package' field value in package item differs from '${packageName}'`,
    );
  }
}

export function validatePluginFormat(
  doc: Document,
  pluginPackages: Set<string>,
): asserts doc is Document & {
  contents: YAMLSeq<YAMLMap<string, JsonValue>>;
} {
  if (!isSeq(doc.contents))
    throw new ConfigFormatError(
      'Invalid installation configuration, plugin packages must be a list',
    );
  for (const item of doc.contents.items) {
    validatePackageFormat(item);
    const packageToValidate = item.get('package') as string;
    if (!pluginPackages.has(packageToValidate)) {
      throw new ConfigFormatError(
        `Invalid configuration, package '${packageToValidate}' is not part of plugin configuration`,
      );
    }
  }
}

/**
 * Describes the first syntax error in a YAML text with its line and column,
 * or returns undefined when the text parses. An unclosed quote is reported at
 * the quote that opened the value: the parser only notices it where the text
 * runs out, often the end of the document.
 */
export function findYamlSyntaxError(text: string): string | undefined {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter });
  const [error] = doc.errors;
  if (!error) return undefined;
  let offset = error.pos[0];
  if (error.code === 'MISSING_CHAR') {
    visit(doc, {
      Scalar(_key, node) {
        if (node.type?.startsWith('QUOTE_') && node.range?.[1] === offset) {
          offset = node.range[0];
        }
      },
    });
  }
  const { line, col } = lineCounter.linePos(offset);
  const reason = error.message.split(' at line ')[0];
  return `Invalid YAML at line ${line}, column ${col}: ${reason}`;
}

/**
 * Parses the text of the installation file. The backend later writes the whole
 * file again, so anything that cannot be read is an error that names the file
 * and the problem. The error goes to the log, so it leaves out the reason of
 * the parser, which can repeat a value of the file. With withAliasValues, the
 * document has the value of each alias in place of the alias.
 */
export function parseInstallationFile(
  text: string,
  file: string,
  { withAliasValues = false } = {},
) {
  const fail = (problem: string) =>
    new ConfigFormatError(
      `Cannot read the installation file ${file}: ${problem}`,
    );

  const syntaxError = findYamlSyntaxError(text);
  if (syntaxError) throw fail(syntaxError.split(': ')[0]);

  const doc = parseDocument(text);
  let values: unknown;
  try {
    values = doc.toJS();
  } catch {
    throw fail('Invalid YAML, an alias cannot be resolved');
  }
  const checked = withAliasValues
    ? new Document(values, { aliasDuplicateObjects: false })
    : doc;
  try {
    validateConfigurationFormat(checked);
  } catch (e) {
    throw fail((e as Error).message);
  }
  return checked;
}
