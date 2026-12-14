import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { MathText } from '../MathText';
import { useData } from '../api';
import { Badge, Button, Empty, ErrorBox, Field, Loading, useApp } from '../ui';
import type { WikiAudit, WikiAuditIssue, WikiSystem } from '../types';
import './WikiQualityReview.css';

const issueNames: Record<string, string> = {
  'missing-evidence': '缺少原文证据',
  'citation-markers': '引用编号有误',
  'empty-page': '正文为空',
  'broken-link': '关联页缺失',
  'duplicate-title': '知识页同名',
  'unorganized-source': '资料待整理',
  'failed-source': '资料解析失败',
  'duplicate-source': '重复资料',
  'unresolved-discussion': '讨论待解决',
  'orphan': '缺少反向链接',
  'draft': '草稿待核对',
};

const priorityNames = { high: '高优先级', medium: '中优先级', info: '一般提示' };
const priorityOrder = ['high', 'medium', 'info'] as const;
const priorityTones = { high: 'red', medium: 'orange', info: 'gray' } as const;
const pageSize = 30;

function issueScope(issue: WikiAuditIssue) {
  return issue.global ? 'workspace' : issue.system_id || 'unassigned';
}

function IssueRow({ issue, scopeTitle }: { issue: WikiAuditIssue; scopeTitle: string }) {
  return <li className="wiki-review-row">
    <div className="wiki-review-meta">
      <Badge tone={priorityTones[issue.severity]}>{priorityNames[issue.severity]}</Badge>
      <span>{issueNames[issue.kind] ?? issue.kind}</span>
      <span>{scopeTitle}</span>
    </div>
    <a className="wiki-review-target" href={'#' + issue.path}>
      <strong><MathText text={issue.title} /></strong><ArrowUpRight size={16} aria-hidden="true" />
    </a>
    {issue.context && <small className="wiki-review-context">{issue.context}</small>}
    <p>{issue.detail}</p>
    {!!issue.related?.length && <details>
      <summary>查看同名候选页（{issue.related.length}）</summary>
      <ul className="wiki-review-related">{issue.related.map(candidate => <li key={candidate.id}>
        <a href={'#/wiki/' + encodeURIComponent(candidate.id)}>
          <MathText text={candidate.title} />{candidate.context && <span> · {candidate.context}</span>}
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </li>)}</ul>
    </details>}
  </li>;
}

export default function WikiQualityReview({ system, systems }: { system?: string | null; systems: WikiSystem[] }) {
  const { revision } = useApp();
  const [reload, setReload] = useState(0);
  const { data, error, loading } = useData<WikiAudit>('/api/wiki/audit', revision + reload);
  const [scope, setScope] = useState(system || 'all');
  const [priority, setPriority] = useState('all');
  const [kind, setKind] = useState('all');
  const [limit, setLimit] = useState(pageSize);

  const issues = data?.issues ?? [];
  const scopeTitles = new Map(systems.map(row => [row.id, row.title]));
  scopeTitles.set('unassigned', '待归类');
  scopeTitles.set('workspace', '空间级问题');
  const scopeCounts = new Map<string, number>();
  const priorityCounts = new Map<string, number>();
  const kindCounts = new Map<string, number>();
  const scoped: WikiAuditIssue[] = [];
  for (const issue of issues) {
    const key = issueScope(issue);
    scopeCounts.set(key, (scopeCounts.get(key) ?? 0) + 1);
    if (scope !== 'all' && scope !== key) continue;
    scoped.push(issue);
    priorityCounts.set(issue.severity, (priorityCounts.get(issue.severity) ?? 0) + 1);
    if (priority === 'all' || priority === issue.severity) {
      kindCounts.set(issue.kind, (kindCounts.get(issue.kind) ?? 0) + 1);
    }
  }
  const matching = scoped.filter(issue =>
    (priority === 'all' || priority === issue.severity) && (kind === 'all' || kind === issue.kind));
  matching.sort((a, b) => priorityOrder.indexOf(a.severity) - priorityOrder.indexOf(b.severity));
  const kinds = [...new Set([...kindCounts.keys(), ...(kind === 'all' ? [] : [kind])])];

  return <section className="panel wiki-audit">
    <div className="section-heading">
      <div>
        <h2>知识库质量检查</h2>
        {data && <p className="small muted">检查时间 {new Date(data.checked_at).toLocaleString('zh-CN')}</p>}
      </div>
      <Button variant="secondary" loading={loading} onClick={() => setReload(value => value + 1)}>重新检查</Button>
    </div>
    {error && <ErrorBox message={error} retry={() => setReload(value => value + 1)} />}
    {!data && !error && <Loading />}
    {data && <>
      <div className="wiki-review-filters">
        <Field label="检查范围">
          <select value={scope} onChange={event => {
            setScope(event.target.value); setLimit(pageSize);
          }}>
            <option value="all">全部范围（{issues.length}）</option>
            {[...scopeTitles.entries()].map(([id, title]) =>
              <option key={id} value={id}>{title}（{scopeCounts.get(id) ?? 0}）</option>)}
          </select>
        </Field>
        <Field label="优先级">
          <select value={priority} onChange={event => {
            setPriority(event.target.value); setLimit(pageSize);
          }}>
            <option value="all">全部优先级（{scoped.length}）</option>
            {priorityOrder.map(value => <option key={value} value={value}>
              {priorityNames[value]}（{priorityCounts.get(value) ?? 0}）
            </option>)}
          </select>
        </Field>
        <Field label="问题类型">
          <select value={kind} onChange={event => { setKind(event.target.value); setLimit(pageSize); }}>
            <option value="all">全部类型（{[...kindCounts.values()].reduce((sum, count) => sum + count, 0)}）</option>
            {kinds.map(value => <option key={value} value={value}>
              {issueNames[value] ?? value}（{kindCounts.get(value) ?? 0}）
            </option>)}
          </select>
        </Field>
      </div>
      <p className="small muted wiki-review-count" role="status">匹配 {matching.length} 项 · 范围内共 {scoped.length} 项</p>
      {matching.length > 0 ? <>
        <ul className="wiki-review-list">{matching.slice(0, limit).map((issue, index) =>
          <IssueRow key={`${issue.path}:${issue.kind}:${index}`} issue={issue}
            scopeTitle={scopeTitles.get(issueScope(issue)) ?? '知识体系'} />)}</ul>
        {matching.length > limit && <Button variant="secondary" className="wiki-review-more"
          onClick={() => setLimit(value => value + pageSize)}>显示更多（剩余 {matching.length - limit} 项）</Button>}
      </> : <Empty title={scoped.length ? '没有匹配的检查结果' : '当前没有待处理提示'}
        text={scoped.length ? '可以调整优先级或问题类型。' : '当前范围内的资料与知识页通过了这次检查。'} />}
    </>}
  </section>;
}
