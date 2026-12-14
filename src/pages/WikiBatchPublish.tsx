import { useEffect, useState } from 'react';
import { api, post } from '../api';
import { MathText } from '../MathText';
import type { WikiPage } from '../types';
import { Button, ErrorBox, Modal } from '../ui';

type BlockedPage = { id: string; title: string; reason: string };
type Preview = { ready: string[]; blocked: BlockedPage[] };
type Result = { published: string[]; blocked: BlockedPage[] };
type Page = Pick<WikiPage, 'id' | 'title' | '_version'>;

const endpoint = '/api/wiki/batch-publish';

function payload(pages: Page[]) {
  return { ids: pages.map(page => page.id), versions: Object.fromEntries(pages.map(page => [page.id, page._version])) };
}

function PublishPageList({ pages }: { pages: { id: string; title: string; reason?: string }[] }) {
  return <ul className="batch-delete-list">{pages.map(page => <li key={page.id}>
    <a href={'#/wiki/' + encodeURIComponent(page.id)} target="_blank" rel="noopener noreferrer">
      <MathText text={page.title || '已移除的知识页'} />
    </a>
    {page.reason && <p className="small muted">{page.reason}</p>}
  </li>)}</ul>;
}

export default function WikiBatchPublish({ pages, onClose }: {
  pages: Page[];
  onClose: (published: boolean, refreshNeeded: boolean) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api<Preview>(endpoint, {
      method: 'POST',
      body: JSON.stringify({ ...payload(pages), preview: true }),
      signal: controller.signal,
    }).then(data => {
      if (!controller.signal.aborted) setPreview(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError((err as Error).message);
    });
    return () => controller.abort();
  }, [pages, attempt]);

  const readyIds = new Set(preview?.ready);
  const ready = pages.filter(page => readyIds.has(page.id));
  const knownBlocked = preview?.blocked ?? [];
  const blocked = (result ? [...knownBlocked, ...result.blocked] : knownBlocked).map(page => ({
    ...page, title: page.title || pages.find(selected => selected.id === page.id)?.title || '',
  }));
  const close = () => {
    if (!publishing) onClose(!!result?.published.length, result !== null || blocked.length > 0);
  };

  async function publish() {
    if (publishing || !ready.length) return;
    setPublishing(true);
    setError('');
    try {
      setResult(await post<Result>(endpoint, payload(ready)));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  return <Modal title="批量核对并发布" onClose={close} wide>
    {result ? <h3 role="status">已发布 {result.published.length} 篇知识页</h3> : preview ? <>
      {!!ready.length && <>
        <h3>待确认发布 · {ready.length} 篇</h3>
        <p className="small muted">确认前请核对正文和原文证据。点击标题会在新标签页打开知识页。</p>
        <PublishPageList pages={ready} />
      </>}
    </> : !error && <p className="small muted" role="status">正在检查 {pages.length} 篇草稿的发布条件…</p>}
    {!!blocked.length && <>
      <h3>需要处理 · {blocked.length} 篇</h3>
      <PublishPageList pages={blocked} />
    </>}
    {error && <ErrorBox message={error} retry={preview ? undefined : () => {
      setError('');
      setAttempt(n => n + 1);
    }} />}
    <div className="form-footer">
      <Button type="button" variant="secondary" disabled={publishing} onClick={close}>
        {result ? '完成' : '取消'}
      </Button>
      {!result && !!ready.length && <Button type="button" loading={publishing} onClick={publish}>
        确认发布 {ready.length} 篇
      </Button>}
    </div>
  </Modal>;
}
