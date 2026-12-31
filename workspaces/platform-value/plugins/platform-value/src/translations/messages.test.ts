import { ptMessages } from './pt';
import { platformValueMessages } from './ref';

describe('the page messages', () => {
  it.each([
    ['English', platformValueMessages, /ticket/i],
    ['Portuguese', ptMessages, /chamado/i],
  ])(
    'say nothing about tickets in %s, because no source reads them',
    (_language, messages, ticket) => {
      expect(JSON.stringify(messages)).not.toMatch(ticket);
    },
  );

  it.each([
    [
      'English',
      platformValueMessages.how.timeSaved.source,
      "A run without one takes the template's current estimate.",
    ],
    [
      'Portuguese',
      ptMessages['how.timeSaved.source'],
      'Uma execução sem estimativa recebe a estimativa atual do template.',
    ],
  ])(
    'say in %s which estimate a run without one takes',
    (_language, source, sentence) => {
      expect(source).toContain(sentence);
    },
  );
});
