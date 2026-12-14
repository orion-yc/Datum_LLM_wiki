import { useEffect, useState } from 'react';
import { api } from '../api';
import type { WikiSystem } from '../types';
import { Button, ErrorBox, Modal } from '../ui';

type DeleteImpact = { pages: number; books: number; active_books: number };
type Preview = { system: WikiSystem; impact: DeleteImpact };
type DeleteFailure = { system: WikiSystem; reason: string };

function systemEndpoint(id: string) {
  return '/api/wiki/systems/' + encodeURIComponent(id);
}

export default function WikiSystemDelete({ systems, onClose }: {
  systems: WikiSystem[]; onClose: (deleted: string[], attempted: boolean) => void;
}) {
  const [revision, setRevision] = useState(0);
  const [previews, setPreviews] = useState<Preview[] | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<{ deleted: string[]; failures: DeleteFailure[] } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const reviewed: Preview[] = [];
        for (const system of systems) {
          const impact = await api<DeleteImpact>(systemEndpoint(system.id) + '/delete-impact', { signal: controller.signal });
          reviewed.push({ system, impact });
        }
        if (!controller.signal.aborted) setPreviews(reviewed);
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message);
      }
    }
    void load();
    return () => controller.abort();
  }, [systems, revision]);

  const active = previews?.some(({ impact }) => impact.active_books > 0);
  const canDelete = previews && !active && !deleting && !result;

  function reload() {
    setError('');
    setPreviews(null);
    setRevision(current => current + 1);
  }

  async function confirm() {
    if (!canDelete) return;
    setDeleting(true);
    const deleted: string[] = [];
    const failures: DeleteFailure[] = [];
    for (const { system, impact } of previews) {
      try {
        await api(systemEndpoint(system.id), {
          method: 'DELETE',
          body: JSON.stringify({ pages: impact.pages, books: impact.books }),
        });
        deleted.push(system.id);
      } catch (failure) {
        failures.push({ system, reason: (failure as Error).message });
      }
    }
    setDeleting(false);
    if (failures.length) setResult({ deleted, failures });
    else onClose(deleted, true);
  }

  function close() {
    if (!deleting) onClose(result?.deleted ?? [], Boolean(result));
  }

  const single = systems.length === 1;
  return <Modal title={single ? '删除体系' : '批量删除体系'} subtitle={single ? systems[0].title : undefined} onClose={close}>
    {result ? <>
      <p role="status">已删除 {result.deleted.length} 个体系，{result.failures.length} 个体系未确认删除。</p>
      <ul className="batch-delete-list">{result.failures.map(({ system, reason }) => (
        <li key={system.id}><strong>{system.title}</strong><small>{reason}</small></li>
      ))}</ul>
    </> : <>
      {!previews && !error && <p role="status" className="muted">正在检查影响范围…</p>}
      {previews && <>
        {single ? <Impact impact={previews[0].impact} /> : <ul className="batch-delete-list">
          {previews.map(({ system, impact }) => (
            <li key={system.id}><strong>{system.title}</strong><Impact impact={impact} /></li>
          ))}
        </ul>}
        <p className="muted">原始资料仍可在资料库查看。</p>
      </>}
      {error && <ErrorBox message={error} />}
    </>}
    <div className="form-footer">
      <Button variant="secondary" disabled={deleting} onClick={close}>{result ? '完成' : '取消'}</Button>
      {(error || active) && !result && <Button variant="secondary" onClick={reload} disabled={deleting}>重新检查</Button>}
      {!result && <Button variant="danger" loading={deleting} onClick={confirm} disabled={!canDelete}>
        {single ? '确认删除体系' : `确认删除 ${systems.length} 个体系`}
      </Button>}
    </div>
  </Modal>;
}

function Impact({ impact }: { impact: DeleteImpact }) {
  return <>
    <p>{impact.pages || impact.books
      ? `删除后，${impact.pages} 篇知识页和 ${impact.books} 本书的目录将移到「待归类」。`
      : '这个体系没有知识页或书籍目录。'}</p>
    {impact.active_books > 0 && <p role="status" className="muted">
      有 {impact.active_books} 本书正在整理。等任务结束后可重新检查。
    </p>}
  </>;
}
