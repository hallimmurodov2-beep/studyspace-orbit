'use strict';
/* One row per subject. The same calculations drive the report card, the
   subject view and its target calculator. A trial never writes a grade. */
const GRADE_KINDS = [['classwork','Classwork'],['homework','Homework'],['quiz','Quiz'],['test','Test'],['exam','Exam'],['project','Project']];
const integerScale = () => state.settings.gradeScale !== 100;
const lowestMark = () => ({5:2,10:1})[state.settings.gradeScale] ?? 0;
const grNum = value => value == null ? '—' : String(Math.round((+value+Number.EPSILON)*100)/100);
const grTitle = g => g.title || GRADE_KINDS.find(([k])=>k===g.kind)?.[1] || 'Grade';
const grLink = id => '#/grades/'+encodeURIComponent(id);
const grSorted = grades => grades.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date));
const grTerms = () => state.terms.slice().sort((a,b)=>a.start.localeCompare(b.start));
const grTerm = () => byId(state.terms,ui.grades.term) || currentTerm();
const grMark = (text,level,big=false) => html`<span class="gr-mark num ${level===3?'gr-high':level===0?'gr-low':''} ${big?'big':''}">${text}</span>`;
function gradeBadge(value,max,big) {
  const label=max && max!==state.settings.gradeScale ? grNum(value)+'/'+grNum(max) : grNum(value);
  return grMark(label,value==null?null:gradeLevel(value,max),big);
}
function recordedGradeBadge(g) {
  if (!g.eduId) return gradeBadge(g.value,g.max);
  return grMark(g.eduMark||'Feedback',countsForAverage(g)?gradeLevel(g.value,g.max):null);
}
function grSubject(id,term) {
  const school=term && schoolSubject(id,term);
  const recorded=school ? school.records.concat(school.manual) : state.grades.filter(g=>g.subjectId===id && inRange(g,term));
  const official=term && officialMark(id,term.id);
  const avg=subjectAverage(id,term);
  const goal=term && goalOf(id,term.id);
  return {id,term,school,official,avg,goal,recorded:grSorted(recorded),subject:subjectOf(id)};
}
function grPicker(term,report=false) {
  if(!term)return '';
  return html`<select class="select gr-term" data-change="gr-term" aria-label="Grading period">
    ${options(grTerms().map(t=>[t.id,t.name]),report?'':term.id)}
    ${route.arg?'':html`<option value="" ${report?raw('selected'):''}>Report card</option>`}
  </select>`;
}
ON.change['gr-term']=el=>setUI(u=>{
  u.grades.report=!el.value;
  if(el.value)u.grades.term=el.value;
});
const grAddButton=(id='',term)=>html`<button class="btn primary" data-act="new-grade" data-subject="${id}" data-term="${term?.id||''}">${icon('plus',16)}Add grade</button>`;

// A separate estimate for a single final worth a stated percentage. The
// category-weighted school calculator on a subject page still uses the full book.
function finalScoreNeeded(current,target,weight) {
  if (![current,target,weight].every(x=>Number.isFinite(x) && x>=0 && x<=100) || weight===0) return null;
  const left=current*(100-weight);
  const required=(target*100-left)/weight;
  return {
    required: Math.max(0, Math.ceil(required*100-1e-8)/100),
    best: Math.floor(left+100*weight+1e-8)/100
  };
}
function examCalculator() {
  return html`<div class="gr-exam-estimate" data-key="final-estimate" data-keep>
    <p class="soft">Use percentages to try a goal without changing your grades.</p>
    <div class="gr-exam-inputs">
      ${[['current','Current grade','82'],['target','Goal','85'],['weight','Final weight','30']].map(([key,label,example])=>html`
        <label class="field"><span>${label}</span><span class="gr-percent">
          <input class="input num" type="number" inputmode="decimal" placeholder="e.g. ${example}" min="${key==='weight'?'0.01':'0'}" max="100" step="0.01" data-input="gr-needed" name="${key}" aria-label="${label} in percent"><span aria-hidden="true">%</span>
        </span></label>`)}
    </div>
    <output aria-live="polite">The final’s weight is its share of your overall grade.</output>
  </div>`;
}
ON.input['gr-needed'] = el=>{
  const root=el.closest('.gr-exam-estimate'), fields=$$('input',root), out=$('output',root);
  const invalid=fields.find(f=>!f.validity.valid);
  if(invalid){
    out.textContent=invalid.name==='weight'?'Enter a weight above 0 and up to 100%.':'Enter a grade between 0 and 100%. Use up to two decimal places.';
    return;
  }
  const [current,target,weight]=fields.map(f=>f.valueAsNumber);
  const answer=finalScoreNeeded(current,target,weight);
  if(!answer){out.textContent='Fill in all three percentages for an estimate.';return;}
  const {required,best}=answer;
  out.innerHTML=(required>100 ?
    html`<b>At most ${grNum(best)}% overall</b>Even 100% on the final would fall short of ${target}%.` :
    required===0 ? html`<b>Your goal is already within reach</b>Even a zero would leave you at or above ${target}% overall.` :
    html`<b>At least ${grNum(required)}% on the final</b>That would bring your overall grade to ${target}% or higher.`).s;
};
function firstGrades() {
  return html`<div class="gr-first">
    <section class="sheet gr-start">
      <div class="gr-symbol">${icon('star',26)}</div>
      <h2>Start with one grade</h2>
      <p class="soft">Add a score to see your average and set a goal for your next test.</p>
      <a class="linkbtn" href="#/edupage">${icon('school',18)}Import from EduPage</a>
      <a class="linkbtn" href="#/settings/year">${icon('settings',18)}Change the ${state.settings.gradeScale}-point scale</a>
    </section>
    <section class="sheet gr-calc">
      <h2>Final exam calculator</h2>${examCalculator()}
    </section>
  </div>`;
}


VIEWS.grades={
  title:'Grades',icon:'star',
  render(arg) {
    const subject=subjectOf(arg);
    const term=grTerm(), report=!!ui.grades.report && !!term && !subject;
    if(subject)return grDetail(grSubject(subject.id,term));
    const rows=state.subjects.map(s=>grSubject(s.id,term)).sort((a,b)=>
      Number(b.official!=null || !!b.recorded.length)-Number(a.official!=null || !!a.recorded.length) ||
      Number(!!b.subject.pinned)-Number(!!a.subject.pinned) || a.subject.name.localeCompare(b.subject.name));
    const graded=rows.map(r=>r.official??r.avg).filter(v=>v!=null);
    const official=rows.filter(r=>r.official!=null).length;
    const provisional=rows.filter(r=>r.school?.provisional).length;
    const included=new Set(state.subjects.map(s=>s.id));
    const knownPeriods=new Set(state.terms.map(t=>schoolPeriod(t)?.id).filter(Boolean));
    const extra=state.grades.filter(g=>!included.has(g.subjectId) || (state.terms.length &&
      !(g.eduId && g.eduPeriod ? knownPeriods.has(g.eduPeriod) : termOf(g.date))));
    const average=graded.length ? grNum(sum(graded)/graded.length) : '';
    return html`<div class="page gr-page" data-key="grades">
      <div class="page-head gr-head"><div><h1>${report ? 'Report card' : 'Grades'}</h1>
        <p class="gr-paper">${report ? '' : term ? term.name+' · ' : ''}${state.settings.gradeScale}-point scale · ${fmtDate(todayStr(),{day:'numeric',month:'long',year:'numeric'})}</p>
        ${report ? html`<p class="gr-paper">Underlined marks are final. Other results are estimates.</p>` : ''}
      </div>
        <div class="actions">${grAddButton('',report?null:term)}</div>
      </div>
      ${rows.length ? html`<div class="gr-toolbar">${grPicker(term,report)}
        ${report?'':average ? html`<p>${term?'Term':'Overall'} average <strong class="num">${average}</strong> / ${state.settings.gradeScale}</p>` :
        html`<p class="soft small">${state.settings.gradeScale}-point scale</p>`}
      </div>
      ${report?grReport(rows):html`
        <div class="sheet gr-book">
          <div class="gr-columns small soft"><span>Subject</span><span class="gr-recent">Latest grades</span><span class="gr-goal">Goal</span><span>Result</span></div>
          ${rows.map(grRow)}
        </div>
        <div class="gr-caption">
          <p class="soft small">${average?
            (official ? 'Final marks replace averages in the term result.' : 'Choose a subject to see what you need on your next assessment.') :
            'Add your first grade or choose a subject to set a goal.'}
            ${provisional ? nt(provisional,'provisional mark','provisional marks')+' included.':''}</p>
          ${term?html`<button class="linkbtn" data-act="gr-report">Report card</button>`:''}
        </div>
        <details class="fold sheet gr-calc"><summary>Final exam calculator</summary>${examCalculator()}</details>`}` : firstGrades()}
      ${extra.length ? html`<details class="fold block"><summary>Other grades (${extra.length})</summary>
        <p class="soft small">These grades fall outside your current terms or have no matching subject.</p>
        ${grHistory(grSorted(extra),true)}</details>`:''}
    </div>`;
  }
};
ACT['gr-report']=()=>setUI(u=>{u.grades.report=true;});
function grRow(row) {
  const {subject:s,recorded,avg,official,goal,school}=row;
  const result=official??avg;
  const latest=recorded.slice(0,6).reverse();
  const label=official!=null?'Final':school?.provisional?'Provisional':result!=null?'Average':'';
  return html`<a class="gr-columns gr-row" href="${grLink(s.id)}" data-key="subject-${s.id}" style="--c:${s.color}">
    <span class="gr-name"><span class="sticker">${icon(s.icon||'book',18)}</span><span>${s.name}
      ${goal!=null?html`<small>Goal ${goal}</small>`:''}</span></span>
    <span class="gr-recent">${latest.length ? latest.map(recordedGradeBadge) : html`<span class="small soft">No grades yet</span>`}</span>
    <span class="gr-goal num">${goal??'—'}</span>
    <span class="gr-result"><b class="num">${grNum(result)}</b><small>${label}</small></span>
    ${icon('right',16)}
  </a>`;
}
function grReport(rows) {
  const terms=grTerms();
  const short=name=>{const m=/^(\d+)\D*\s(quarter|semester|term)$/i.exec(name);return m?m[2][0].toUpperCase()+m[1]:name;};
  return html`<div class="block"><div class="sheet gr-card">
    <table><caption class="sr-only">Report card</caption><thead><tr><th scope="col">Subject</th>
      ${terms.map(t=>html`<th scope="col" title="${t.name}"><button data-act="gr-finals" data-term="${t.id}" aria-label="Edit ${t.name} marks">${short(t.name)}</button></th>`)}
      <th scope="col">Year</th></tr></thead>
      <tbody>${rows.map(({subject:s})=>html`<tr>
        <th scope="row"><a href="${grLink(s.id)}">${s.name}</a></th>
        ${terms.map(t=>{
          const final=officialMark(s.id,t.id), mark=termResult(s.id,t);
          const label=final!=null?'Final':schoolSubject(s.id,t)?.provisional?'Provisional':'Average';
          return html`<td><button class="${final!=null?'gr-final':''}" data-act="gr-finals" data-id="${s.id}" data-term="${t.id}" aria-label="${s.name}, ${t.name}, ${label} ${grNum(mark)}">${grNum(mark)}</button></td>`;
        })}
        <td><b>${grNum(yearResult(s.id))}</b></td></tr>`)}</tbody></table>
    </div>
    <div class="gr-caption"><p class="small soft">Final marks are highlighted. Other results are estimates. Select a term to enter marks.</p>
      <button class="linkbtn" data-act="gr-finals" data-term="${grTerm().id}">Enter final marks</button></div>
    <button class="btn" data-act="gr-print">Print report card</button>
  </div>`;
}
ACT['gr-print']=()=>window.print();
function grHistory(grades,showSubject=false) {
  if(!grades.length) return '';
  return html`<div class="sheet gr-history">${grades.map(g=>{
    const category=g.eduId && byId(state.eduPeriods,g.eduPeriod)?.categories?.find(c=>c.id===g.eduCategory);
    const weighted=countsForAverage(g) && category?.weight!==0;
    return html`<button class="row" data-act="edit-grade" data-id="${g.id}" data-key="grade-${g.id}">
      <span class="row-main"><span class="row-title">${grTitle(g)}</span>
        <span class="row-sub">${[showSubject && subjName(g.subjectId),isYmd(g.date)&&fmtDate(g.date,showSubject?'full':'short'),
          category?.name, !weighted?'Excluded from average':g.weight>1 && 'Weight ×'+g.weight].filter(Boolean).join(', ')}</span></span>
      <span class="row-end">${recordedGradeBadge(g)}${icon(g.eduId?'right':'edit',16)}</span></button>`;
  })}</div>`;
}

function grDetail(row) {
  const {subject:s,term,school,official,goal,avg,recorded}=row;
  const result=official??avg, provisional=school?.provisional;
  const marks=school ? grSorted(school.records) : recorded;
  const showManual=school && school.manual.length;
  const hasChoice=school?.period.provisional===10 && school.avg==null && official==null;
  const hasWeights=school && school.groups.length>0;
  return html`<div class="page gr-detail" data-key="detail-${s.id}-${term?.id}">
    <div class="gr-tools"><a class="back" href="#/grades">${icon('left',16)}Grades</a>${grPicker(term)}</div>
    <div class="page-head gr-head"><div><h1>${s.name}</h1></div>${grAddButton(s.id,term)}</div>
    <div class="split">
      <section class="block">
        <div class="sheet gr-standing">
          <div><span>${official!=null?'Final mark':provisional?'Provisional mark':school?.avg!=null?'School average':'Average'}</span>
            <div class="num"><strong>${grNum(result)}</strong> / ${state.settings.gradeScale}</div></div>
          ${goal!=null?html`<div><span>Goal</span><div class="num"><strong>${goal}</strong></div></div>`:''}
          ${official!=null && avg!=null?html`<div><span>Average</span><div class="num"><strong>${grNum(avg)}</strong></div></div>`:''}
        </div>
        ${hasChoice ? html`<div class="note"><span class="grow">${provisional?'EduPage gives this subject a provisional mark until your first school grade.':'Only grades you enter count until your first school grade.'}</span>
          <button class="btn sm" data-act="grade-provision" data-id="${s.id}" data-period="${school.period.id}">${provisional?'Use my grades':'Use school mark'}</button>
        </div>`:''}
        ${hasWeights ? html`<details class="fold gr-weights"><summary>How grades count</summary>
          <div class="sheet">${school.groups.map(c=>html`<div class="row"><div><span class="row-title">${c.name}</span>
            <span class="row-sub">${c.weight ? 'Category weight ×'+c.weight:'Excluded from the average'}</span></div>
            <b class="num">${grNum(c.avg)}</b></div>`)}</div></details>`:''}
        ${marks.length?html`<h2>${school?'From EduPage':'Grade history'}</h2>${grHistory(marks)}`:''}
        ${showManual ? html`<h2>Grades you added</h2>
          ${school.avg!=null || provisional?html`<p class="soft small">These stay separate from your school result.</p>`:''}
          ${grHistory(grSorted(school.manual))}`:''}
        ${!recorded.length ? html`<p class="soft">No grades recorded for ${term?.name||'this subject'}.</p>`:''}
        ${term ? html`<button class="linkbtn" data-act="gr-finals" data-term="${term.id}" data-id="${s.id}">${official!=null?'Edit final mark':'Enter final mark'}</button>`:''}
      </section>
      <aside class="block">
        ${term && official==null?html`<div class="block-head"><h2>What do I need?</h2></div>
          <button class="sheet pad gr-ask" data-act="gr-calc" data-id="${s.id}" data-term="${term.id}">
            <span>${goal==null?'Pick a target to see what you need on your next assessment.':grGoalText(row,goal)}</span>
            <span class="link">${goal!=null?'Try a score or change goal':'Try a score'}</span>
          </button>`:''}
        <a class="gr-study link" href="#/study/subject/${encodeURIComponent(s.id)}">${icon('book',17)}Study ${s.name}</a>
      </aside>
    </div>
  </div>`;
}
ACT['grade-provision']=el=>{
  const {id,period}=el.dataset;
  if(!subjectOf(id))return;
  commit(()=>{
    const s=subjectOf(id), periods=new Set(s.manualPeriods||[]);
    if(!periods.delete(period)) periods.add(period);
    s.manualPeriods=[...periods];
  });
};

/* Trial scores are not grades. Reuse the gradebook's normalization, category
   weights and exclusions, including when a category receives its first mark. */
function grScenario(row,scores) {
  if(!scores.length || scores.some(g=>!Number.isFinite(g.value) || !Number.isFinite(g.max) ||
    !Number.isFinite(g.weight) || g.weight<=0 || g.max<=0 || g.value<0 || g.value>g.max))return null;
  const school=row.school;
  if(school && (school.provisional || school.avg!=null)) {
    const ids=new Set(school.period.categories.filter(c=>c.weight>0).map(c=>c.id));
    if(ids.size && scores.some(g=>!ids.has(g.eduCategory)))return null;
    return schoolGroups(school.period,[...school.records,...scores]).avg;
  }
  const total=gradeTotals([...(school?school.manual:row.recorded),...scores]);
  return total.weight?total.points/total.weight:null;
}

/* Invert one weighted grade, including when the first score in a new
   category changes the denominator of the whole average. */
function grForecast(row,target,weight=1,category='',trial=null,max=state.settings.gradeScale) {
  const {school,recorded}=row;
  const scale=state.settings.gradeScale;
  const threshold=integerScale() ? target-.5 : target;
  const grouped=school && (school.avg!=null || school.provisional);
  const categories=grouped ? school.period.categories.filter(c=>c.weight>0) : [];
  const chosen=category?categories.find(c=>c.id===category):categories[0];
  const base=gradeTotals(school?(grouped?school.records:school.manual):recorded);
  const raw=chosen ? categoryNeed(school,chosen.id,threshold) : threshold*(base.weight+1)-base.points;
  const inner=chosen && school.groups.find(c=>c.id===chosen.id)?.inner;
  const points=chosen ? inner?.points||0 : base.points;
  const n=chosen ? inner?.weight||0 : base.weight;
  // categoryNeed solves for one more mark. Recover the target category
  // mean, then solve again with the assessment's actual weight.
  const required=raw==null ? null : ((raw+points)/(n+1)*(n+weight)-points)/weight;
  const need=required==null ? null : required>scale+1e-9 ? Infinity :
    Math.max(lowestMark(),Math.ceil(required-1e-9));
  const projected=value=>grScenario(row,[{value,max,weight,eduCategory:chosen?.id}]);
  return {need,categories,chosen,threshold,projected:projected(trial),best:projected(max)};
}
function grGoalText(row,target,weight,category) {
  const scale=state.settings.gradeScale;
  const {need,chosen,best}=grForecast(row,target,weight,category);
  const where=chosen?' in '+chosen.name:'';
  if(need==null)return 'There isn’t enough information to calculate a target.';
  if(need===Infinity)return 'One more grade'+where+' can’t reach '+target+'. A '+scale+' would bring the average to '+grNum(best)+'.';
  return 'You need at least '+need+' out of '+scale+where+' for '+(integerScale()?'a rounded mark':'an average')+' of '+target+'.';
}
function grWeightOptions(weight) {
  const weights=[1,2,3];
  if(weight>0 && !weights.includes(weight)) weights.push(weight);
  return options(weights.map(w=>[w,w===1?'Normal (×1)':'×'+w]),weight);
}
ACT['gr-calc']=el=>{
  const {id,term}=el.dataset;
  const t=byId(state.terms,term);
  if(!t || !subjectOf(id))return;
  const row=grSubject(id,t), scale=state.settings.gradeScale;
  const goal=row.goal ?? Math.max(lowestMark(),Math.min(scale,Math.floor(row.avg??(scale*.8))+1));
  const {categories}=grForecast(row,goal);
  const original=JSON.stringify(row);
  openModal({
    title:'What do I need?',cls:'gr-form',
    body:html`<p class="gr-context">${row.subject.name}, ${t.name}. Current ${row.school?.provisional?'provisional mark':'average'} ${grNum(row.avg)} / ${scale}</p>
      <div class="gr-pair">
        <label class="field"><span>${integerScale()?'Target mark':'Target average'}</span>
          <input class="input num" name="goal" autofocus inputmode="numeric" type="number" min="${lowestMark()}" max="${scale}" step="1" required value="${goal}"></label>
        <label class="field"><span>Next grade weight</span><select class="select" name="weight">${grWeightOptions(1)}</select></label>
      </div>
      ${categories.length ? html`<label class="field"><span>Next category</span><select name="category" class="select">${options(categories.map(c=>[c.id,c.name]),categories[0].id)}</select></label>`:''}
      <div class="note warn" role="status" data-needed></div>
      <p class="small soft gr-context">${integerScale()?'Estimate using half-up rounding. Your teacher decides the final mark.':'Estimate based on a 100-point scale.'}</p>
      <div class="gr-pair">
        <label class="field"><span>Try a score</span><input type="number" step="any" min="0" class="input num" name="trial" placeholder="Optional" inputmode="decimal"></label>
        <label class="field"><span>Out of</span><input type="number" step="any" min="0.01" class="input num" name="max" value="${scale}" inputmode="decimal"></label>
      </div>
      <div data-scenarios></div>
      <button type="button" class="linkbtn gr-add-trial" data-add-trial>${icon('plus',16)}Add another score</button>
      <p role="status" class="small" data-trial></p>`,
    foot:html`<button class="btn quiet" type="button" data-close>Close</button><button type="submit" class="btn primary">Save goal</button>
      ${row.goal!=null?html`<button class="btn danger left" type="submit" data-clear>Clear goal</button>`:''}`,
    onMount:root=>{
      const f=root.querySelector('form'), fields=f.elements;
      function paint() {
        const target=fields.goal.valueAsNumber, weight=+fields.weight.value, category=fields.category?.value;
        const goalOk=fields.goal.validity.valid;
        root.querySelector('[data-needed]').textContent=goalOk?grGoalText(row,target,weight,category):'Enter a whole target from '+lowestMark()+' to '+scale+'.';
        const extra=[...f.querySelectorAll('[data-score]')];
        const scores=[{value:fields.trial.valueAsNumber,max:fields.max.valueAsNumber,weight,eduCategory:category},
          ...extra.map(item=>({
            value:item.querySelector('[data-points]').valueAsNumber,
            max:item.querySelector('[data-max]').valueAsNumber,
            weight:+item.querySelector('[data-weight]').value,
            eduCategory:item.querySelector('[data-category]')?.value
          }))];
        const projected=grScenario(row,scores), output=root.querySelector('[data-trial]');
        const hasTarget=goalOk && projected!=null;
        const result=integerScale() ? roundMark(projected) : projected;
        const status=hasTarget ? (result+1e-9>=target?' This reaches your goal.':' This falls short of your goal.') : '';
        const estimate=projected==null ? '' : 'Your average would be '+grNum(projected)+' / '+scale+
          (integerScale()?' (rounded mark '+result+')':'')+'.';
        output.textContent=!extra.length && !fields.trial.value && !fields.trial.validity.badInput ? 'Trial scores won’t be saved.' :
          projected==null ? 'Fill in each score and check the maximum.' : estimate+status+' Trial scores won’t be saved.';
        output.classList.toggle('gr-estimate',projected!=null);
      }
      const add=f.querySelector('[data-add-trial]'), list=f.querySelector('[data-scenarios]');
      add.onclick=()=>{
        const item=document.createElement('fieldset');
        item.dataset.score='';
        item.innerHTML=html`<legend class="small soft"></legend>
          <div class="gr-pair">
            <label class="field"><span>Score</span><input class="input num" type="number" data-points step="any" min="0" inputmode="decimal"></label>
            <label class="field"><span>Out of</span><input class="input num" type="number" data-max step="any" min="0.01" value="${scale}" inputmode="decimal"></label>
          </div>
          <div class="gr-pair">
            <label class="field"><span>Weight</span><select class="select" data-weight>${grWeightOptions(1)}</select></label>
            ${categories.length?html`<label class="field"><span>Category</span><select class="select" data-category>${options(categories.map(c=>[c.id,c.name]),fields.category.value)}</select></label>`:''}
          </div>
          <button type="button" class="btn quiet sm" data-remove-score>${icon('x',15)}Remove</button>`;
        const renumber=()=>[...list.children].forEach((g,i)=>{
          g.querySelector('legend').textContent='Trial '+(i+2);
          g.querySelector('button').setAttribute('aria-label','Remove trial '+(i+2));
        });
        item.querySelector('[data-remove-score]').onclick=()=>{
          item.remove();renumber();paint();add.focus();
        };
        list.appendChild(item);renumber();paint();
        item.querySelector('input').focus({preventScroll:true});
        f.querySelector('[data-trial]').scrollIntoView({block:'nearest'});
      };
      f.oninput=f.onchange=paint;paint();
    },
    onSubmit:(d,f,button)=>{
      const clear=button?.hasAttribute('data-clear');
      if(!clear && !f.elements.goal.reportValidity())return false;
      if(JSON.stringify(grSubject(id,t))!==original || !byId(state.terms,term)) {toast('These grades changed. Reopen the calculator.');return false;}
      commit(s=>{
        if(clear)delete s.goals[id][term];
        else (s.goals[id] ||= {})[term]=+d.goal;
      });
      toastUndo(clear?'Goal cleared':'Goal saved');
    }
  });
};

function openGradeModal(grade=null,pre={}) {
  if(grade?.eduId){
    const c=byId(state.eduPeriods,grade.eduPeriod)?.categories?.find(x=>x.id===grade.eduCategory);
    const details=[subjName(grade.subjectId),isYmd(grade.date)&&fmtDate(grade.date,'full'),c?.name,
      countsForAverage(grade) && c?.weight!==0 ? 'Weight ×'+grade.weight:'Excluded from average'];
    openModal({title:grTitle(grade),cls:'gr-form narrow',
      body:html`<div class="gr-from">${recordedGradeBadge(grade)}<span>${details.filter(Boolean).join(', ')}</span></div>
        ${grade.eduMultiplicity>1?html`<p>${grade.eduMultiplicity} marks averaging ${grNum(grade.value)} out of ${grade.max}.</p>`:''}
        ${grade.comment?html`<p class="gr-comment">${grade.comment}</p>`:''}
        <p class="small soft">Imported from EduPage. Only your school can change this grade.</p>`,
      foot:html`<button class="btn primary" type="button" data-close>Done</button>`});
    return;
  }
  const original=grade && structuredClone(grade);
  const scale=state.settings.gradeScale, subjects=state.subjects;
  const term=byId(state.terms,pre.term);
  const date=pre.date || (term && !inRange({date:todayStr()},term)?'':todayStr());
  const g=grade||{subjectId:pre.subjectId||ui.grades.open||'',title:pre.title||'',kind:pre.kind||'classwork',
    value:'',max:scale,weight:pre.weight||1,date};
  const choice=subjectOf(g.subjectId)?.id || (subjects.length===1?subjects[0].id:'');
  openModal({
    title:grade?'Edit grade':'Add grade',cls:'gr-form',
    body:html`${subjects.length?html`<label class="field"><span>Subject</span>
        <select class="select" name="subjectId" required>${subjectOptions(choice,'Choose a subject')}<option value="__new__">Add a subject…</option></select>
      </label>`:''}
      <label class="field" data-gr-new ${subjects.length?raw('hidden'):''}><span>Subject name</span>
        <input class="input" name="newSubject" placeholder="e.g. Biology" ${subjects.length?raw('disabled'):raw('autofocus required')}></label>
      <div class="gr-pair"><label class="field"><span>Score</span>
        <input class="input num" type="number" name="value" inputmode="decimal" step="any" min="0" value="${g.value}" required ${choice?raw('autofocus'):''}></label>
        <label class="field"><span>Out of</span><input class="input num" type="number" name="max" inputmode="decimal" step="any" min="0.01" value="${g.max||scale}" required></label>
      </div>
      <label class="field"><span>Date</span><input class="input" type="date" name="date" value="${g.date}" required max="9999-12-31">
        <small data-gr-date></small></label>
      <details class="fold" ${grade||pre.title?raw('open'):''}><summary>Title, type and weight</summary>
        <label class="field"><span>What was it?</span><input class="input" name="title" value="${g.title}" placeholder="e.g. Chapter 3 quiz"></label>
        <div class="gr-pair">
          <label class="field"><span>Type</span><select class="select" name="kind">${options(GRADE_KINDS,g.kind)}</select></label>
          <label class="field"><span>Weight</span><select class="select" name="weight">${grWeightOptions(g.weight)}</select></label>
        </div>
      </details>
      ${state.eduPeriods.length ? html`<p class="small soft">Grades you add stay separate from school averages and provisional marks.</p>`:''}`,
    foot:html`${grade?html`<button type="button" class="btn danger left" data-delete>Delete</button>`:''}
      <button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save grade</button>`,
    onMount:(root,entry)=>{
      const f=root.querySelector('form'), fields=f.elements;
      const text=root.querySelector('[data-gr-date]');
      const hint=()=>{text.textContent=fields.date.value?termOf(fields.date.value)?.name||'Outside your current terms':term?.name||'';};
      hint();fields.date.oninput=hint;
      f.oninput=()=>{fields.value.setCustomValidity('');fields.newSubject.setCustomValidity('');};
      if(fields.subjectId)fields.subjectId.onchange=()=>{
        const add=fields.subjectId.value==='__new__';
        root.querySelector('[data-gr-new]').hidden=!add;
        fields.newSubject.disabled=!add;
        fields.newSubject.required=add;
        if(add)fields.newSubject.focus();
      };
      if(grade)root.querySelector('[data-delete]').onclick=()=>{
        if(JSON.stringify(byId(state.grades,grade.id))!==JSON.stringify(original)) {toast('This grade changed. Reopen it first.');return;}
        commit(s=>{s.grades=s.grades.filter(x=>x.id!==grade.id);});
        closeModal(entry);toastUndo('Grade deleted');
      };
    },
    onSubmit:(d,f)=>{
      if(!f.reportValidity())return false;
      const value=+d.value,max=+d.max;
      if(value>max) {f.elements.value.setCustomValidity('Enter a score from 0 to '+max+'.');f.reportValidity();return false;}
      const existing=grade && byId(state.grades,grade.id);
      if((grade && JSON.stringify(existing)!==JSON.stringify(original)) || scale!==state.settings.gradeScale){
        toast('The gradebook changed. Reopen this grade.');return false;
      }
      let s=subjectOf(d.subjectId), added;
      if(d.newSubject!=null) {
        const name=d.newSubject.trim().replace(/\s+/g,' ');
        if(!name){f.elements.newSubject.setCustomValidity('Enter a subject name.');f.reportValidity();return false;}
        s=state.subjects.find(x=>normName(x.name)===normName(name));
        if(!s) s=added={...subjectFromName(name),name};
      }
      if(!s) {toast('Choose a current subject.');return false;}
      const edits={value,max,subjectId:s.id,date:d.date,weight:+d.weight,kind:d.kind,title:d.title.trim()};
      ui.grades.open=s.id;
      ui.grades.report=false;
      const dest=termOf(d.date);
      if(dest)ui.grades.term=dest.id;
      commit(st=>{
        if(added)st.subjects.push(added);
        if(existing)Object.assign(existing,edits);else st.grades.push({id:uid(),...edits});
      });
      if(route.view==='grades' && route.arg && route.arg!==s.id)go('grades/'+encodeURIComponent(s.id));
      toastUndo(s.name+' grade saved'+(dest?' in '+dest.name:''));
    }
  });
}
ACT['new-grade']=el=>openGradeModal(null,{subjectId:el.dataset.subject,date:el.dataset.date,term:el.dataset.term});
ACT['edit-grade']=el=>{const g=byId(state.grades,el.dataset.id);if(g)openGradeModal(g);};

/* Explicit report-card entries override estimates. Leave a field empty
   to restore the estimate. Paste is previewed in the same editable fields. */
ACT['gr-finals']=el=>{
  const term=byId(state.terms,el.dataset.term);
  if(!term)return;
  const selected=el.dataset.id;
  const subjects=state.subjects.slice(), lo=lowestMark(), scale=state.settings.gradeScale;
  const initial=subjects.map(s=>officialMark(s.id,term.id));
  const focus=subjects.findIndex(s=>s.id===selected);
  openModal({
    title:'Final marks',cls:'gr-form',
    body:html`<p class="gr-context">${term.name}. Enter the marks on your report card. A blank field uses the average.</p>
      <details class="fold gr-paste"><summary>Paste marks</summary>
        <label class="field"><span>Write one subject and mark per line or paste numbers in order.</span>
          <textarea class="input" name="paste" rows="2" placeholder="Biology 8&#10;English 9"></textarea></label>
        <button type="button" class="btn sm" data-fill>Fill in marks</button>
        <p class="small" role="status" data-help></p>
      </details>
      ${subjects.map((s,i)=>html`<label class="gr-entry">
        <span class="dot" style="--c:${s.color}"></span><span class="grow">${s.name}</span>
        <input class="input num" type="number" min="${lo}" max="${scale}" step="1" inputmode="numeric" name="m${i}" data-index="${i}"
          value="${initial[i]??''}" ${focus===i ? raw('autofocus'):''}></label>`)}`,
    foot:html`<button type="button" class="btn quiet" data-close>Cancel</button><button class="btn primary">Save marks</button>`,
    onMount:root=>{
      const inputs=[...root.querySelectorAll('[data-index]')],help=root.querySelector('[data-help]');
      root.querySelector('[data-fill]').onclick=()=>{
        const text=root.querySelector('textarea').value.trim(), matched=new Map();
        const invalid='Use whole marks from '+lo+' to '+scale+'.';
        if(!text) {help.textContent='Paste some marks first.';return;}
        if(/^[\d,;\s]+$/.test(text)) {
          const nums=text.split(/[,;\s]+/).filter(Boolean);
          if(!nums.length || nums.length>inputs.length) {help.textContent='Check how many subjects are listed.';return;}
          nums.forEach((n,i)=>matched.set(i,Number(n)));
        } else {
          for(const line of text.split(/[\n;]+|,\s*(?=\p{L})/u).filter(x=>x.trim())) {
            const pair=parseMarkLines(line)[0];
            if(!pair) {help.textContent='Check the line “'+line+'”.';return;}
            const i=subjects.findIndex(s=>normName(s.name)===normName(pair.name));
            if(i<0 || matched.has(i)) {help.textContent='Check the subject “'+pair.name+'”. Use each listed subject once.';return;}
            matched.set(i,pair.value);
          }
        }
        if(!matched.size || [...matched.values()].some(v=>!Number.isInteger(v) || v<lo || v>scale)){
          help.textContent=invalid;return;
        }
        for(const [i,n] of matched)inputs[i].value=n;
        help.textContent=nt(matched.size,'mark','marks')+' filled in. Check before saving.';
      };
      if(focus>=0)requestAnimationFrame(()=>inputs[focus].scrollIntoView({block:'nearest'}));
    },
    onSubmit:(d,f)=>{
      if(!f.reportValidity())return false;
      const changes=subjects.map((s,i)=>({s,i,next:d['m'+i]===''?null:+d['m'+i]})).filter(({next,i})=>next!==initial[i]);
      if(!changes.length)return;
      if(!byId(state.terms,term.id) || scale!==state.settings.gradeScale ||
          changes.some(({s,i})=>!subjectOf(s.id) || officialMark(s.id,term.id)!==initial[i])) {
        toast('The marks changed elsewhere. Reopen the report card to see the latest marks.');return false;
      }
      commit(st=>{
        for(const {s,next} of changes) {
          if(next==null)delete st.termMarks[s.id][term.id];
          else (st.termMarks[s.id] ||= {})[term.id]=next;
        }
      });
      toastUndo('Final marks saved');
    }
  });
};
