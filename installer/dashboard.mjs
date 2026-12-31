const escapeText = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const renderCheck = ({ status, label, detail, action, trend }) => `
  <li>
    <strong class="${status}">${trend ?? status}</strong>
    <div><b>${escapeText(label)}</b> · ${escapeText(detail)}
    ${status === 'review' ? `<p>${escapeText(action)}</p>` : ''}</div>
  </li>`

const renderProject = ({ name, kind, checks }) => {
  const review = checks.filter(item => item.status === 'review')
  const rest = checks.filter(item => item.status !== 'review')

  return `
    <details data-review="${review.length > 0}">
      <summary><span><bdi>${escapeText(name)}</bdi> <small>${escapeText(kind)}</small></span>
        <span class="${review.length ? 'review' : 'pass'}">${review.length ? `${review.length} to review` : 'Clear'}</span>
      </summary>
      <ul>${[...review, ...rest].map(renderCheck).join('')}</ul>
    </details>`
}

// No external resources or data in executable contexts. Reports work directly from disk.
export function renderDashboard({ date, baseline, absent, projects, summary, reviews, sample = false }) {
  const applicable = summary.pass + summary.review
  const percent = applicable ? Math.round(summary.pass * 100 / applicable) : 0

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Repository health · Way</title>
<style>
:root{color-scheme:light dark;--paper:#fafafa;--ink:#17171a;--dim:#57545e;--line:#d8d6de;--accent:#6532a0;--pass:#03634e;--review:#964217}
@media(prefers-color-scheme:dark){:root{--paper:#141414;--ink:#f7f6fa;--dim:#bbb8c2;--line:#3d3a43;--accent:#c4a7ff;--pass:#7bdfbe;--review:#ffbc82}}
*{box-sizing:border-box}body{background:var(--paper);color:var(--ink);margin:0;font:1rem/1.6 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:64rem;padding:clamp(1.2rem,5vw,4rem);margin:auto}
header{display:flex;align-items:center;justify-content:space-between;gap:1rem;border-bottom:1px solid var(--line);padding-bottom:1rem}
header b{font-size:1.25rem;letter-spacing:-.04em}header b::before{content:'▲';color:var(--accent);margin-right:.5rem}
h1{font-size:clamp(2.3rem,6vw,4.2rem);letter-spacing:-.055em;line-height:1.1;margin:2rem 0 1rem}
p,small,time{color:var(--dim)}small,time{font-size:.875rem;font-weight:400}p{margin:.3rem 0 1rem}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin:1.6rem 0}
.stats div{border-top:1px solid var(--line);padding-top:.75rem;color:var(--dim)}
.stats b{display:block;font-size:2.25rem;color:var(--ink);letter-spacing:-.05em;line-height:1.25}
progress{display:block;width:100%;height:.8rem;accent-color:var(--accent);margin:.6rem 0}
.filters:not([hidden]){display:flex;gap:1rem;align-items:center;flex-wrap:wrap;margin:2rem 0 .7rem}
label{display:flex;gap:.5rem;align-items:center;min-height:44px}input{font:inherit;accent-color:var(--accent)}
input[type=search]{background:transparent;color:inherit;border:1px solid var(--dim);border-radius:.6rem;padding:.65rem .9rem;width:100%;min-width:0}
label:first-child{flex:1 1 16rem;white-space:nowrap}input[type=search]{flex:1}label:last-child{cursor:pointer}input[type=checkbox]{width:1.2rem;height:1.2rem}
:focus-visible{outline:3px solid var(--accent);outline-offset:4px}
details{border-top:1px solid var(--line)}details:last-child{border-bottom:1px solid var(--line)}
summary{display:flex;align-items:center;gap:.8rem;padding:1.15rem 0;cursor:pointer;list-style:none;font-weight:650}
summary::-webkit-details-marker{display:none}summary::before{content:'+';font:1.25rem monospace;color:var(--accent)}
details[open] summary::before{content:'−'}summary span:first-child{flex:1;min-width:0}summary small{margin-left:.4rem}
ul{margin:0 0 1.5rem;list-style:none;padding:0}li{padding:.8rem 0;border-top:1px dashed var(--line);display:grid;grid-template-columns:7rem 1fr;gap:.5rem}
strong{text-transform:uppercase;letter-spacing:.06em;font:600 .8rem/2 monospace;color:var(--dim)}
.pass{color:var(--pass)}.review{color:var(--review)}li p{margin:.25rem 0}
@media(max-width:36rem){.stats{grid-template-columns:repeat(2,1fr)}li{grid-template-columns:1fr;gap:0}summary small{display:block;margin:0}}
</style>
</head>
<body><main>
<header><b>Way</b><time>${escapeText(date.slice(0, 10))} · ${sample ? 'Sample report' : 'Local report'}</time></header>
<h1>Repository health</h1>
<p>Open a project to see each check and what to do next.</p>
<div class="stats">
<div><b>${projects.length}</b>Projects</div><div><b>${summary.pass}</b>Passed</div>
<div><b>${summary.review}</b>To review</div><div><b>${summary.skip}</b>Skipped</div>
</div>
${applicable ? `<progress value="${summary.pass}" max="${applicable}" aria-label="Checks passed"></progress>
<p>${percent}% of applicable checks passed.</p>` : '<p>No applicable checks.</p>'}
${baseline ? `<p>Since ${escapeText(baseline.slice(0, 10))} · ${summary.resolved} resolved · ${summary.new} new · ${summary.recurring} recurring · ${absent} absent projects</p>` : ''}
${projects.length > 1 && reviews.length ? `<p><b>Most common checks to review</b><br>
${reviews.slice(0, 3).map(item => `${escapeText(item.label)} (${item.count})`).join(' · ')}</p>` : ''}
<div class="filters" hidden id="filters">
<label>Find <input type="search" placeholder="Project or kind"></label>
<label><input type="checkbox">Needs review</label></div>
<p role="status"></p>
${projects.map(renderProject).join('')}
</main>
<script>
const filters = document.getElementById('filters')
filters.hidden = false
const search = document.querySelector('[type=search]')
const review = document.querySelector('[type=checkbox]')
const projects = Array.from(document.querySelectorAll('details'))
filters.addEventListener('input', () => {
  let visible = 0
  for (const project of projects) {
    const match = project.querySelector('summary span').textContent.toLowerCase().includes(search.value.trim().toLowerCase())
    project.hidden = !match || (review.checked && project.dataset.review !== 'true')
    if (!project.hidden) visible++
  }
  document.querySelector('[role=status]').textContent = visible ? visible + ' of ' + projects.length + ' projects' : 'No matching projects.'
})
</script>
</body></html>`
}
