// Lab indices are stable because saved study sessions and shared links use them.
const direct=(activity,label,settings={},model)=>({activity,label,settings,model});

export const springLessonLabs={
  '21.1':direct(0,'Trace lymph from the right hand',{route:0},'lymph-drainage'),
  '21.2':direct(5,'Investigate the response to a barrier breach',{},'node'),
  '21.3':direct(3,'Match the presenting cell, MHC class and T cell',{route:0},'node'),
  '21.4':direct(2,'Compare antibody responses after exposure',{series:1}),
  '21.5':direct(3,'Choose an effector for an extracellular target',{route:2}),
  '21.6':direct(4,'Compare deficiency, hypersensitivity and autoimmunity'),
  '21.7':direct(6,'Compare graft and altered-self recognition',{},'immune-organs'),
  '22.1':direct(3,'Identify an alveolar exchange surface',{},'alveolar-exchange'),
  '22.2':direct(0,'Follow pleural pressure through a breath',{moment:0},'pleura'),
  '22.3':direct(2,'Measure vital capacity on a spirogram',{},'pleura'),
  '22.4':direct(3,'Predict exchange across a thickened barrier',{condition:0},'alveolar-exchange'),
  '22.5':direct(4,'Compare oxygen content and hemoglobin affinity',{},'alveolar-exchange'),
  '22.6':direct(5,'Predict oxygen pressure and acclimatization after ascent'),
  '22.7':direct(6,'Interpret evidence from a developing lung',{},'lung-lobes'),
  '23.1':direct(3,'Identify a layer from a gut-wall section',{},'enteric-wall'),
  '23.2':direct(6,'Predict a digestive response to stretch or acid',{},'enteric-wall'),
  '23.3':direct(1,'Trace the path of a swallowed bolus',{route:0}),
  '23.4':direct(4,'Match a gastric cell, secretion and consequence',{},'alimentary-tract'),
  '23.5':direct(2,'Compare intestinal tissue fields',{},'distal-colon'),
  '23.6':direct(1,'Trace bile from the gallbladder',{route:1},'accessory-ducts'),
  '23.7':direct(5,'Follow dietary fat through lymph to storage or use',{},'villus'),
  '24.1':direct(4,'Trace matter and energy in coupled reactions',{},'metabolic-cell'),
  '24.2':direct(5,'Follow glucose carbon and electron transfer',{},'metabolic-cell'),
  '24.3':direct(0,'Follow fat mobilization during fasting',{state:1},'adipose'),
  '24.4':direct(3,'Track the nitrogen and carbon of alanine',{},'metabolic-cell'),
  '24.5':direct(0,'Compare fed and fasting metabolism',{},'fuel-organs'),
  '24.6':direct(1,'Calculate net heat storage'),
  '24.7':direct(2,'Compare dietary energy contributions'),
  '25.1':direct(2,'Predict the volume and concentration of urine'),
  '25.2':direct(0,'Trace urine through the collecting system',{route:2},'urinary-tract'),
  '25.3':direct(0,'Trace a papilla to the renal pelvis',{route:2},'kidney'),
  '25.4':direct(0,'Trace filtered water through a nephron',{route:1},'nephron-pair'),
  '25.5':direct(3,'Change glomerular pressures and predict GFR',{},'filtration-barrier'),
  '25.6':direct(1,'Measure how reabsorption changes excretion'),
  '25.7':direct(5,'Test renal autoregulation',{},'glomerulus'),
  '25.8':direct(2,'Test ADH and the medullary gradient',{},'nephron-pair'),
  '25.9':direct(2,'Test a weakened medullary gradient',{adh:1,gradient:0},'nephron-pair'),
  '25.10':direct(4,'Trace renal signals to marrow, intestine and circulation'),
  '26.1':direct(0,'Predict a cell-volume change',{},'fluid-spaces'),
  '26.2':{...direct(2,'Predict water conservation after ADH release',{adh:1,gradient:1},'nephron-pair'),chapter:25},
  '26.3':direct(3,'Identify six electrolytes from their physiological roles',{},'fluid-spaces'),
  '26.4':direct(2,'Predict compensation before the second blood gas',{panel:0},'renal-buffer'),
  '26.5':direct(2,'Interpret the disturbance and predict the next blood gas',{panel:2},'respiratory-buffer'),
  '27.1':direct(1,'Trace sperm from a seminiferous tubule',{route:0},'sperm-route'),
  '27.2':direct(0,'Align a hormone trace with ovarian tissue',{interval:0},'ovarian-follicle'),
  '27.3':direct(3,'Change the signals to both embryonic ducts'),
  '28.1':direct(6,'Reconstruct fertilization before cleavage',{},'cleavage-implantation'),
  '28.2':direct(0,'Interpret an early embryonic stage',{},'cleavage-implantation'),
  '28.3':direct(7,'Follow fetal blood and place growth on a timeline',{},'placental-exchange'),
  '28.4':direct(5,'Trace pregnancy, maternal adaptation and the stages of labor',{},'birth-orientation'),
  '28.5':direct(1,'Trace the effects of the first breath',{event:0},'fetal-shunts'),
  '28.6':direct(1,'Trace milk ejection during suckling',{event:2},'lactating-unit'),
  '28.7':direct(4,'Choose family evidence and revise the inheritance prediction')
};

// Keep fragment routes compatible with the course picker, saved study links
// and the browser's native back/forward navigation. Old numeric-only links work.
export const springLabRoutePattern=/^ap3-lab-2[1-8](?:\/\d+(?:\/(?:from-2[1-8]\.\d+|[a-zA-Z]+-\d+(?:\.\d+)?))*)?$/;

export function labRoute(chapter,activity,settings={},from=''){
  const segments=['ap3-lab-'+chapter,String(activity)];
  if(from)segments.push('from-'+from);
  for(const [key,value] of Object.entries(settings))segments.push(key+'-'+value);
  return segments.join('/');
}

export function readLabRoute(segments){
  const settings={};
  let from='';
  for(const segment of segments){
    if(segment.startsWith('from-')&&Object.hasOwn(springLessonLabs,segment.slice(5)))from=segment.slice(5);
    const match=/^([a-zA-Z]+)-(\d+(?:\.\d+)?)$/.exec(segment);
    if(match&&match[1]!=='from')settings[match[1]]=Number(match[2]);
  }
  return {from,settings};
}
