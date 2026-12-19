import { it, expect } from 'vitest';
import { renderCopy } from '../chat-format';
import { readPastedCopy } from '../src/core/parse-source';

it('groups by locale without inventing text and round trips into the workbook parser', () => {
  const block = renderCopy(
    JSON.stringify({
      items: [
        { language: 'fr', title: 'Bonjour !', subtitle: '' },
        { language: 'ES', title: ' ¡Hola! ', subtitle: ' Hasta 3 cuotas ' },
        { language: 'en', title: ' 🎁 Save $10 ', subtitle: ' Ends May 8 ' },
        { language: 'EN', title: 'Shop AliExpress', subtitle: '' },
      ],
    }),
  );
  const body =
    'EN\n主：🎁 Save $10\n副：Ends May 8\n主：Shop AliExpress\n副：\nES\n主：¡Hola!\n副：Hasta 3 cuotas\nFR\n主：Bonjour !\n副：';
  expect(block).toBe('```\n' + body + '\n```');
  const [row] = readPastedCopy(body);
  expect(row.locales.en[1]).toEqual({ title: 'Shop AliExpress', subTitle: '' });
  expect(row.locales.es[0].title).toBe('¡Hola!');
  expect(row.locales.fr[0].title).toBe('Bonjour !');
});
