import {getProgress, recordAttempt, shuffle} from './storage.js';
import {creditedSystemQuestions, completedSystemCount, systemQuestions} from './foundations-systems.js';

export function mountSystemPractical(root, escape) {
  let credited = creditedSystemQuestions(getProgress().attempts);
  let queue = shuffle(systemQuestions.filter(q => !credited.has(q.id)));
  function draw(focus = false) {
    const q = queue.shift();
    const count = completedSystemCount(credited);
    if (!q) {
      root.innerHTML = `<h3 tabindex="-1">All eleven systems recalled</h3><p>You identified every system from an example and matched each system to an organ and its function.</p><button type="button">Practice all eleven again</button>`;
      root.querySelector('button').onclick = () => { queue = shuffle(systemQuestions); draw(true); };
    } else {
      const options = shuffle([q.answer, ...q.distractors]);
      root.innerHTML = `<p class="eyebrow">Organ systems · ${count} of 11 recalled in both directions</p><h3 tabindex="-1">${escape(q.prompt)}</h3><div class="foundation-case-choices">${options.map(answer => `<button type="button">${escape(answer)}</button>`).join('')}</div><p role="status">Choose the best match.</p><button type="button" data-system-next hidden>Continue →</button>`;
      const next = root.querySelector('[data-system-next]');
      const buttons = [...root.querySelectorAll('.foundation-case-choices button')];
      buttons.forEach((button, index) => button.onclick = () => {
        if (button.disabled) return;
        const correct = options[index] === q.answer;
        for (const option of buttons) option.disabled = true;
        recordAttempt({id: q.id, topic: q.topic, mode: 'Organ systems practical', correct});
        if (correct) credited.add(q.id);
        else { credited.delete(q.id); queue.push(q); }
        root.querySelector('[role="status"]').textContent = (correct ? 'Correct. ' : 'Try this item again later in this round. ') + q.explanation;
        next.hidden = false;
        next.focus({preventScroll: true});
      });
      next.onclick = () => draw(true);
    }
    if (focus) root.querySelector('h3').focus({preventScroll: true});
  }
  draw();
}
