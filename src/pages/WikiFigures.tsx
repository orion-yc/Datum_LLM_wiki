import { useEffect, useState } from 'react';
import { api } from '../api';
import type { WikiEvidence, WikiPage } from '../types';
import { PdfFigures } from './PdfFigures';

type Caption = { number: string; page: number; title: string };
type SourceCaptions = { sourceId: string; captions: Caption[] };
const figureNumber = /(?:图|\bfig(?:ure)?\.?)\s*(\d{1,4}(?:[.．–—-]\d{1,4}){0,2})(?!\d)/gi;
const reference = /如图|见图|下图|上图|插图|图示|图\s*\d|\bfig(?:ure)?\.?\s*\d/i;

function matchCaption(number: string, books: SourceCaptions[], evidence: WikiEvidence[]) {
  const choices = books.flatMap(book => book.captions
    .filter(caption => caption.number === number)
    .map(caption => ({ book, caption })));
  const sameBook = choices.filter(({ book }) => evidence.some(c => c.source_id === book.sourceId));
  const samePage = sameBook.filter(({ book, caption }) =>
    evidence.some(c => c.source_id === book.sourceId && c.page === caption.page));
  if (samePage.length === 1) return samePage[0];
  if (sameBook.length === 1) return sameBook[0];
  if (!evidence.length && choices.length === 1) return choices[0];
}

export function useWikiFigures(page: WikiPage) {
  const sources = reference.test(page.body)
    ? [...new Set(page.citations.filter(c => c.type === 'pdf').map(c => c.source_id))]
    : [];
  const key = sources.join(',');
  const [catalog, setCatalog] = useState<{ key: string; books: SourceCaptions[] }>();
  useEffect(() => {
    if (!key) return;
    const ids = key.split(',');
    const controller = new AbortController();
    async function load() {
      const books: SourceCaptions[] = [];
      for (const sourceId of ids) {
        try {
          const captions = await api<Caption[]>(`/api/sources/${sourceId}/pdf-figures/captions`, { signal: controller.signal });
          books.push({ sourceId, captions });
        } catch {
          if (controller.signal.aborted) return;
          // A cited page remains usable even if the book has no readable caption index.
          books.push({ sourceId, captions: [] });
        }
      }
      if (!controller.signal.aborted) setCatalog({ key, books });
    }
    void load();
    return () => controller.abort();
  }, [key]);

  if (!sources.length || catalog?.key !== key) return;
  const books = catalog.books;
  return () => {
    const shown = new Set<string>();
    const shownPages = new Set<string>();
    return (block: string) => {
      const text = block.replace(/`[^`]*`/g, '');
      if (!reference.test(text)) return null;
      const evidence = [...text.matchAll(/\[(\d+)\]/g)]
        .map(match => page.citations[Number(match[1]) - 1])
        .filter(c => c?.type === 'pdf');
      const numbers = [...text.matchAll(figureNumber)].map(match => match[1].replace(/．/g, '.').replace(/[–—]/g, '-'));
      const figures = [];
      let matched = false;
      for (const number of numbers) {
        const match = matchCaption(number, books, evidence);
        if (!match) continue;
        matched = true;
        const { book, caption } = match;
        const id = book.sourceId + '/' + number;
        if (shown.has(id)) continue;
        shown.add(id);
        const siblings = book.captions.filter(item => item.page === caption.page);
        const pageKey = book.sourceId + '/' + caption.page;
        const firstOnPage = !shownPages.has(pageKey);
        shownPages.add(pageKey);
        const label = '图 ' + number + (caption.title ? ' · ' + caption.title : '');
        figures.push(<PdfFigures key={id} sourceId={book.sourceId} page={caption.page}
          illustration={{ label, index: siblings.indexOf(caption), count: siblings.length, firstOnPage }} />);
      }
      // A generic “如图所示” can only be located through the paragraph's own evidence.
      if (!matched) {
        const candidates = evidence.length ? evidence : page.citations.length === 1 ? page.citations : [];
        for (const cite of candidates) {
          if (cite.type !== 'pdf') continue;
          const id = cite.source_id + '/' + cite.page;
          if (shownPages.has(id)) continue;
          shownPages.add(id);
          figures.push(<PdfFigures key={id} sourceId={cite.source_id} page={cite.page}
            illustration={{ label: '', index: -1, count: 0, firstOnPage: true }} />);
        }
      }
      return figures.length ? <div className="wiki-figures">{figures}</div> : null;
    };
  };
}
