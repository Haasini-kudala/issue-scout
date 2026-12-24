'use strict';
const $ = id => document.getElementById(id);
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function icon(id) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#' + id);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
function button(label, cls, action) {
  const node = el('button',cls,label);
  node.type = 'button';
  node.onclick = action;
  return node;
}
function link(label, url, cls) {
  const a = el('a',cls,label);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
const states = {
  clear:['Worth asking','No sign of competing work in the records checked. Confirm with the maintainer.'],
  review:['Check first','An open PR mentions the issue or someone asked to work on it. Read the thread.'],
  taken:['In progress','Someone is assigned or an open PR proposes a fix. Look for another issue.'],
  unknown:['Incomplete','Some records were unavailable. Check the missing information on GitHub.']
};
function tag(status) {
  const node = el('span','tag '+status,states[status][0]);
  node.prepend(el('span','dot'));
  return node;
}
for (const [k,v] of Object.entries(states)) {
  const line = el('div');
  line.append(tag(k),v[1]);
  $('legend').append(line);
}
$('guide').onclick = () => $('how').showModal();
$('dismiss').onclick = () => $('how').close();
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$('toast').hidden = true,2800);
}

const key = i => i.repo.toLowerCase() + '#' + i.number;
const url = i => 'https://github.com/'+i.repo+'/issues/'+i.number;
const localKey = 'issue-scout:saved:v1';
const mobile = matchMedia('(max-width:740px)');
let saved = [];
try {
  saved = JSON.parse(localStorage.getItem(localKey) || '[]').filter(i => {
    try {
      return ScoutGitHub.parseRepo(i.repo) === i.repo && Number.isSafeInteger(i.number)
        && Array.isArray(i.prs) && Array.isArray(i.labels) && Array.isArray(i.assignees)
        && Object.hasOwn(states,i.status) && typeof i.title === 'string';
    } catch { return false; }
  });
} catch { /* Storage can be disabled. The session still works. */ }
let result, rows, selected, filter, bookmarks = false, busy = false;
function showing() { return bookmarks ? saved : rows; }
function store() {
  try { localStorage.setItem(localKey,JSON.stringify(saved)); }
  catch { toast('Storage is unavailable. Saved for this session only.'); }
}
function reset() { selected = null; filter = 'all'; $('query').value = ''; render(); }
function load(data) {
  result = data;
  bookmarks = false;
  const now = new Date().toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  rows = Scout.analyze(data).map((r,n)=>({
    ...r, repo:data.repo, date:data.date || now, sample:!!data.date,
    discussionComplete:data.issues[n].discussionComplete ?? data.issues[n].comments === 0,
    complete:data.complete, comments:data.issues[n].comments
  }));
  if (!data.date) {
    saved = saved.map(i=>rows.find(r=>key(r)===key(i)) || i);
    if (saved.length) store();
  }
  reset();
}
function toggle(i) {
  const exists = saved.some(s=>key(i)===key(s));
  if (exists) saved = saved.filter(s=>key(i)!==key(s));
  else saved.push(i);
  toast(exists?'Removed from saved issues':'Issue saved in this browser');
  store();
  render();
}
function issueRow(i) {
  const active = key(i) === selected;
  const row = el('div','row'+(active?' chosen':''));
  const main = button('', 'rowMain', ()=>{
    selected = key(i);
    render();
    if (mobile.matches) $('detail').scrollIntoView({block:'nearest'});
    $('detail').focus({preventScroll:true});
  });
  main.setAttribute('aria-pressed',String(active));
  main.setAttribute('aria-controls','detail');
  const body = el('span','rowText');
  const meta = el('span','meta');
  meta.append(el('span','',(bookmarks?i.repo+' ':'')+'#'+i.number));
  if (i.beginner) meta.append(el('span','','Beginner friendly'));
  if (i.prs.length) {
    const pr = el('span','', ' '+i.prs.length+' PR'+(i.prs.length===1?'':'s'));
    pr.prepend(icon('pr'));
    meta.append(pr);
  }
  if (i.assignees.length) meta.append(el('span','','Assigned'));
  else if (i.claim) meta.append(el('span','','Possible claim'));
  else meta.append(el('span','','Unassigned'));
  body.append(el('span','title',i.title),meta);
  main.append(icon('issue'),body,tag(i.status));
  const added = saved.some(s=>key(s)===key(i));
  const save = button('','icon',()=>{
    toggle(i);
    const buttons = [...$('list').querySelectorAll('.row .icon')];
    (buttons.find(b=>b.dataset.key===key(i)) || buttons[0] || $('saved')).focus({preventScroll:true});
  });
  save.dataset.key = key(i);
  save.append(icon('book'));
  save.title = (added?'Unsave':'Save')+' issue #'+i.number;
  save.setAttribute('aria-label',save.title);
  save.setAttribute('aria-pressed',String(added));
  row.append(main,save);
  return row;
}
function evidence(symbol,label,...values) {
  const line = el('div','evidence');
  const value = el('div','value');
  value.append(...values);
  line.append(icon(symbol),label,value);
  $('detail').append(line);
}
function showDetail(i) {
  const d = $('detail');
  d.replaceChildren();
  const top = el('div','top');
  top.append(el('span','ref','ISSUE #'+i.number),tag(i.status));
  d.append(top,el('h3','',i.title),el('p','',i.reason));
  if(i.labels.length) d.append(el('p','',i.labels.join(' · ')));
  d.append(el('div','eyebrow','Evidence'));
  evidence('person','Assignee',i.assignees.map(a=>'@'+a).join(', ') || 'None');
  const links = i.prs.map(pr => {
    const a = link('#'+pr.number+' ↗','https://github.com/'+i.repo+'/pull/'+pr.number);
    a.title = pr.title;
    a.setAttribute('aria-label','Pull request '+pr.number+' '+pr.title);
    return a;
  });
  evidence('pr','Open PRs',...(links.length ? links : [i.complete ? 'No match' : 'Partial scan']));
  let discussion = i.comments===0?'No comments':i.discussionComplete?'No claims found':i.assignees.length?'Skipped · assigned':'Partial scan';
  if (i.claim) {
    const id = i.claim.url.match(/#issuecomment-\d+$/)?.[0] || '';
    discussion = link('@'+i.claim.author+' ↗',url(i)+id);
  }
  evidence('chat','Discussion',discussion);
  if(i.claim) d.append(el('blockquote','quote','“'+i.claim.excerpt+'”'));
  if(i.sample || bookmarks) d.append(el('p','note',(i.sample?'Sample from ':'Saved scan from ')+i.date+' · Recheck before starting.'));
  const actions = el('div','ctas');
  const go = link('Open issue',url(i),'primary');
  go.append(icon('out'));
  const refresh = button('Recheck','',()=>start(url(i)));
  refresh.prepend(icon('refresh'));
  refresh.disabled = busy;
  actions.append(go,refresh);
  d.append(actions);
  if (i.status === 'clear' || i.status === 'review') {
    const details = el('details');
    const text = el('textarea');
    text.setAttribute('aria-label','Editable message for the maintainer');
    text.value = 'Hi! I’m interested in #'+i.number+'. '+(i.status==='review' ? 'I saw some activity here. Is there a part that still needs help?' : 'Is this still open for a contribution? I’d like to take it on if no one is working on it.');
    const copy = button('Copy message','',async()=>{
      try {
        await navigator.clipboard.writeText(text.value);
        toast('Copied. Nothing was posted.');
      } catch {
        text.focus(); text.select(); toast('Text selected. Press Ctrl+C or ⌘C.');
      }
    });
    copy.prepend(icon('copy'));
    details.append(el('summary','','Draft a message to the maintainer'),text,copy);
    d.append(details);
  }
}
function render() {
  const demo = !!result.date;
  const list = $('list');
  const d = $('detail');
  $('nsaved').textContent = saved.length;
  $('saved').setAttribute('aria-pressed',String(bookmarks));
  $('name').textContent = bookmarks?'Saved issues':result.repo;
  $('mode').textContent = bookmarks?'This browser':demo?'Sample · '+result.date:'Live scan';
  $('demo').hidden = !bookmarks && demo;
  $('demo').textContent = bookmarks?'Back to results':'View sample';
  $('warning').textContent = !bookmarks?result.warnings.join(' '):'';
  $('warning').hidden = !$('warning').textContent;
  const q = $('query').value.trim().toLowerCase();
  const matched = showing().filter(i=>[i.repo,'#'+i.number,i.title,...i.labels].join(' ').toLowerCase().includes(q));
  $('filters').replaceChildren();
  const tabs = [['all','All issues'],...Object.entries(states).map(([k,v])=>[k,v[0]])];
  for (const [value,name] of tabs) {
    const n = matched.filter(i=>value==='all'||i.status===value).length;
    if (value==='unknown' && !n && filter!==value) continue;
    const tab = button('',value,()=>{
      filter = value; selected = null; render();
      $('filters').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    });
    if(value!=='all') tab.append(el('span','dot'));
    tab.append(name,el('small','',n));
    tab.setAttribute('aria-pressed',String(value===filter));
    $('filters').append(tab);
  }
  const items = matched.filter(i=>filter==='all'||i.status===filter);
  if (!items.some(i=>key(i)===selected)) selected = items.length?key(items[0]):null;
  // Mobile places the details inside the list. Preserve that node across
  // filters and empty results so the next render can still find it.
  if (d.parentElement === list) list.after(d);
  list.replaceChildren();
  d.hidden = !items.length;
  if(!items.length) {
    const empty = el('div','empty');
    if (q || filter!=='all') empty.append('No issues match these filters.',button('Clear filters','',reset));
    else if (bookmarks) empty.append('Use the bookmark beside an issue to save it here.');
    else empty.append('No open issues found in the records checked. Try another repository or an open issue link.');
    list.append(empty);
  }
  for (const i of items) {
    list.append(issueRow(i));
    if (selected===key(i)) {
      showDetail(i);
      if (mobile.matches) list.append(d);
      else list.after(d);
    }
  }
  $('foot').textContent = bookmarks ? 'Snapshots are stored only in this browser. Recheck an issue to update it.' :
    demo ? 'Six examples from a public GitHub scan on 24 Dec 2026. Scan again to see current activity.' :
    rows.length+' issue'+(rows.length===1?'':'s')+' · '+result.pulls.length+' open PRs checked · '+new Date(result.scanned).toLocaleTimeString()+' · Always confirm with a maintainer.';
}
async function start(input) {
  if (busy) return;
  const form = $('scan'), status = $('progress');
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),35000);
  busy = true;
  $('repoInput').value = input;
  $('examples').hidden = true;
  $('go').disabled = true;
  $('go').querySelector('span').textContent = 'Scanning';
  form.setAttribute('aria-busy','true');
  status.className = '';
  let completed = false;
  try {
    const data = await ScoutGitHub.scan(input,{signal:controller.signal,onProgress:text=>status.textContent=text});
    status.textContent = '';
    busy = false;
    load({...data,scanned:Date.now()});
    completed = true;
  } catch (error) {
    status.className = 'error';
    status.textContent = (controller.signal.aborted?'Scan timed out. Please try again.':error.message)+' Previous results are unchanged.';
  } finally {
    busy = false;
    clearTimeout(timer);
    $('go').disabled = false;
    $('go').querySelector('span').textContent = 'Scan';
    $('examples').hidden = !!status.textContent;
    form.removeAttribute('aria-busy');
    $('detail').querySelectorAll('button:disabled').forEach(b=>b.disabled=false);
    if (completed && mobile.matches) $('summary').scrollIntoView({block:'start'});
  }
}
$('repoInput').oninput = ()=>{if (!busy) { $('progress').textContent=''; $('examples').hidden=false; }};
$('scan').onsubmit = event => { event.preventDefault(); start($('repoInput').value); };
$('examples').querySelectorAll('button').forEach(b=>b.onclick=()=>start(b.dataset.example));
$('saved').onclick = ()=>{ bookmarks=!bookmarks; reset(); };
$('demo').onclick = ()=>{
  if(bookmarks) {bookmarks=false;reset();return;}
  if(!busy) {
    $('repoInput').value='';
    $('progress').textContent='';
    $('examples').hidden=false;
    load(ScoutSample);
  }
};
$('query').oninput = render;
mobile.addEventListener('change',render);
load(ScoutSample);
