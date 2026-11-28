// Organ, system, and principal function correspond to OpenStax A&P 2e §1.2.
export const systemExamples = [
  ['Integumentary', 'Skin', 'Forms a barrier that limits water loss'],
  ['Skeletal', 'Femur', 'Supports body weight and acts as a lever'],
  ['Muscular', 'Biceps brachii', 'Produces movement by flexing the elbow'],
  ['Nervous', 'Brain', 'Integrates signals and coordinates rapid responses'],
  ['Endocrine', 'Thyroid gland', 'Releases hormones that influence metabolic rate'],
  ['Cardiovascular', 'Heart', 'Pumps blood through vessels'],
  ['Lymphatic', 'Lymph node', 'Filters lymph and supports immune responses'],
  ['Respiratory', 'Lung', 'Exchanges gases between air and blood'],
  ['Digestive', 'Small intestine', 'Digests food and absorbs most nutrients'],
  ['Urinary', 'Kidney', 'Adjusts water and solute excretion in urine'],
  ['Reproductive', 'Ovary', 'Matures and releases oocytes for reproduction']
];

export const systemQuestions = systemExamples.flatMap(([system, organ, role], i) => {
  const systemName = row => row[0] + ' system';
  const example = row => row[1] + ' · ' + row[2];
  const options = [2, 5, 8].map(offset => systemExamples[(i + offset) % systemExamples.length]);
  const base = {
    lesson: '1.2', objectives: ['1.2.2'], topic: 'Chapter 1', type: 'choice',
    source: 'OpenStax A&P 2e §1.2', explanation: `In the ${system.toLowerCase()} system, the ${organ.toLowerCase()} ${role.toLowerCase()}.`,
    system
  };
  const prefix = 'ex-1.2-system-' + system.toLowerCase();
  return [
    {...base, id: prefix + '-system', prompt: `The ${organ.toLowerCase()} ${role.toLowerCase()}. Which organ system does this illustrate?`, answer: systemName(systemExamples[i]), distractors: options.map(systemName)},
    {...base, id: prefix + '-organ', prompt: `Which organ and function illustrate the ${system.toLowerCase()} system?`, answer: example(systemExamples[i]), distractors: options.map(example)}
  ];
});

export function creditedSystemQuestions(attempts) {
  const credited = new Set();
  for (const attempt of attempts) {
    if (attempt.mode !== 'Organ systems practical') continue;
    if (attempt.correct && !attempt.assisted) credited.add(attempt.id);
    else credited.delete(attempt.id);
  }
  return credited;
}

export function completedSystemCount(credited) {
  return systemExamples.filter(([system]) => systemQuestions.filter(q => q.system === system).every(q => credited.has(q.id))).length;
}
