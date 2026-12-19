import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { exportBatch, packageDownload } from '../src/core/export-batch';
import { inspectTemplate } from '../src/core/inspect-template';
import { elements, readWorkbook, xml } from '../src/core/ooxml';
import { readPastedCopy, readSource, readTextSource } from '../src/core/parse-source';
import { defaultBytes } from './fixtures';

it('trims only pasted title and subtitle edges across languages and groups', async () => {
  const text =
    'EN\n主：　🔥 Hello  world! \t\n副：\tLine one\n  Line two　\nES\n Hola!　\n\tOferta  hoy \n Otra ';
  const [row] = readPastedCopy(text);
  expect(row.locales.en).toEqual([{ title: '🔥 Hello  world!', subTitle: 'Line one\n  Line two' }]);
  expect(row.locales.es).toEqual([
    { title: 'Hola!', subTitle: 'Oferta  hoy' },
    { title: 'Otra', subTitle: '' },
  ]);
  const [uploaded] = await readSource(new TextEncoder().encode(text), 'copy.txt');
  expect(uploaded.locales.en[0]).toEqual({
    title: '　🔥 Hello  world! \t',
    subTitle: '\tLine one\n  Line two　',
  });
});

const names = ['示例一', '示例二', '示例三', '示例四', '示例五', '示例六', 'Example VII'];
const payload = names
  .map((name, index) => {
    const groups = (prefix: string) =>
      Array.from(
        { length: 5 },
        (_, i) =>
          i + 1 + '\\. 主：' + prefix + ' ' + (i + 1) + ' 🇨🇱\n副：\t' + index + '  ' + i + ' ',
      ).join('\n');
    return [name + (index === 0 ? '：' : ''), 'EN', groups('Hello'), 'ES', groups('¡Hola!')].join(
      '\n',
    );
  })
  .join('\n');

describe('named TXT and pasted copy', () => {
  it('exports five unlabeled pairs per language without mistaking the last subtitle for a new name', async () => {
    const pairs = (prefix: string) =>
      Array.from({ length: 5 }, (_, i) => ({
        title: prefix + ' ' + (i + 1),
        subTitle: '  ' + prefix + ' ""pickup point"" 🇨🇱 ' + (i + 1) + ' ',
      }));
    const en = pairs('Pickup');
    const es = pairs('Retiro');
    const block = (code: string, items: typeof en) =>
      [code, items.map(({ title, subTitle }) => title + '\n\n' + subTitle).join('\n\n\n')].join(
        '\n\n',
      );
    const text = block('en', en) + '\n\n\n' + block('eS', es);

    const [row, extra] = readTextSource(text, 'paste');
    expect(extra).toBeUndefined();
    expect(row.locales).toEqual({ en, es });
    const uploaded = await readSource(new TextEncoder().encode(text), 'upload.txt');
    expect(uploaded).toEqual([{ ...row, source: 'upload.txt' }]);

    const template = { ...(await inspectTemplate(await defaultBytes())), extendRows: true };
    const [file] = await exportBatch(uploaded, template);
    const { sheets } = await readWorkbook(file.bytes);
    for (const [copy, column] of [
      [en, template.locales.en_US],
      [es, template.locales.es_ES],
    ] as const) {
      expect(sheets[0].rows.slice(1).map((cells) => cells[column])).toEqual(
        copy.flatMap(({ title, subTitle }) => [title, subTitle]),
      );
    }
  });

  it('keeps the final title when an unlabeled section has an odd number of copy lines', () => {
    const [row] = readTextSource('FR\nTitre\n\nSous-titre\n\nNouveau titre', 'paste');
    expect(row.locales.fr).toEqual([
      { title: 'Titre', subTitle: 'Sous-titre' },
      { title: 'Nouveau titre', subTitle: '' },
    ]);
  });

  it('exports seven named sheets with five bilingual groups via the bundled template', async () => {
    const markdown = payload.replace(/\n/g, '\\\r\n');
    const pasted = readTextSource(markdown, 'paste');
    const uploaded = await readSource(new TextEncoder().encode(markdown), 'upload.txt');
    expect(pasted.map((row) => row.id)).toEqual(names);
    expect(uploaded).toEqual(pasted.map((row) => ({ ...row, source: 'upload.txt' })));
    expect(uploaded[0].locales.en[4]).toEqual({ title: 'Hello 5 🇨🇱', subTitle: '\t0  4 ' });

    const template = { ...(await inspectTemplate(await defaultBytes())), extendRows: true };
    const files = await exportBatch(uploaded, template);
    const archive = await JSZip.loadAsync((await packageDownload(files)).bytes);
    expect(Object.keys(archive.files)).toEqual(names.map((name) => 'push_' + name + '.xlsx'));

    for (const [i, file] of files.entries()) {
      const { sheets, zip } = await readWorkbook(file.bytes);
      const rows = sheets[0].rows;
      expect(rows).toHaveLength(11);
      for (const [locale, col] of [
        ['en', template.locales.en_US],
        ['es', template.locales.es_ES],
      ] as const) {
        for (let j = 0; j < 5; j++) {
          expect(rows[1 + j * 2][col]).toBe(uploaded[i].locales[locale][j].title);
          expect(rows[2 + j * 2][col]).toBe(uploaded[i].locales[locale][j].subTitle);
        }
      }
      const doc = xml(await zip.file(template.path)!.async('string'));
      expect(elements(doc, 'dimension')[0].getAttribute('ref')).toBe('A1:AL11');
      expect(
        elements(doc, 'row')
          .find((row) => row.getAttribute('r') === '11')
          ?.getAttribute('ht'),
      ).toBe('17');
      expect(rows[10][1]).toBe('subTitle');
    }
  });

  it('keeps a multiline subtitle with its language and reports empty or repeated sections', () => {
    const text = '示例：\r\nEN:\r\n1. 主：Hello\r\n副：Line one\r\nLine two\r\nES：\r\n主：Hola';
    expect(readTextSource(text, 'paste')[0].locales.en[0].subTitle).toBe('Line one\r\nLine two');
    expect(() => readTextSource('示例\nEN\nES\n主：Hola', 'paste')).toThrow('没有文案');
    expect(() => readTextSource('示例\nEN\n主：Hello\nEN\n主：Again', 'paste')).toThrow(
      '语言标记重复',
    );
  });
});
