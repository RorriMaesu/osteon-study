import {shuffle} from './ap2-practical-session.js';
import {openCaseProgress} from './ap2-case-progress.js';
import {showNeuralMap} from './ap2-neural-review-maps.js';

// Each stop names one decision and the link it adds to the learner's route.
function stop(prompt, right, alternatives, explanation) {
  return {prompt, right, alternatives, explanation};
}

export const neuralReviewStations = {
  '12.5': {
    key: 'receptor-effects', title: 'Predict a synaptic response', group: 'Test a prediction',
    cases: [
      {name:'Glutamate at an AMPA receptor', start:'The target cell rests at −65 mV. Its firing threshold is −50 mV. The AMPA channel reverses near 0 mV.', steps:[
        stop('Which conductance increases when glutamate opens an AMPA receptor?', 'Cation conductance', ['Chloride conductance', 'Water permeability'], 'AMPA receptors conduct sodium and potassium. At −65 mV the net current through an open AMPA channel is inward.'),
        stop('Which change in firing becomes more likely?', 'Depolarization toward threshold', ['Hyperpolarization toward −70 mV', 'An obligatory action potential'], 'Current through the open channel drives voltage toward 0 mV. The size and timing of the EPSP determine whether the initial segment reaches threshold.')
      ]},
      {name:'GABA at a GABA-A receptor', start:'The target cell rests at −65 mV. Threshold is −50 mV. In this adult cell, the chloride reversal potential is −70 mV. Treat the channel as chloride-selective in this example.', steps:[
        stop('Which conductance increases first?', 'Chloride conductance', ['Voltage-gated sodium conductance', 'Calcium conductance in the releasing terminal'], 'GABA-A receptors directly open anion channels. GABA-B receptors act through G proteins.'),
        stop('Predict the immediate voltage change.', 'Toward −70 mV', ['Toward 0 mV', 'Directly to −50 mV'], 'Increasing chloride conductance draws voltage toward the specified chloride reversal potential.'),
        stop('An excitatory current arrives while these channels are open. What is its likely effect compared with the same input alone?', 'A smaller voltage rise', ['A larger voltage rise', 'An identical spike every time'], 'Open channels increase membrane conductance. The same excitatory current can now produce a smaller EPSP, an effect called shunting inhibition.')
      ]},
      {name:'Glycine near the reversal potential', start:'At a spinal synapse, both resting voltage and the chloride reversal potential are −68 mV. Threshold is −50 mV.',steps:[
        stop('A glycine receptor opens. Which change occurs despite little initial voltage shift?', 'Chloride conductance increases', ['Voltage immediately reaches threshold', 'The potassium gradient disappears'], 'Opening glycine receptor channels increases chloride conductance. At the chloride reversal potential the net chloride current is zero.'),
        stop('An EPSP arrives before the glycine channels close. What do you predict?', 'A smaller EPSP', ['An unchanged membrane conductance', 'A guaranteed action potential'], 'The extra conductance opposes the departure from −68 mV. Inhibition can occur even with little initial change in resting voltage.')
      ]}
    ]
  },
  '13.2': {
    key:'basal-routes',title:'Trace the direct and indirect basal nuclei circuits',group:'Trace a pathway',
      figure:'13.10',
    cases:[
      {name:'Direct pathway',start:'Follow a signal from motor cortex through the direct pathway for a selected movement. The output nuclei normally maintain tonic inhibition of the motor thalamus.',steps:[
        stop('Which structure receives the cortical input?', 'Striatum', ['Subthalamic nucleus via the indirect striatal route', 'Motor thalamus via the output nuclei'], 'The corticostriatal synapse is excitatory. Here the direct-pathway striatal neurons increase firing.'),
        stop('Which output neurons do these striatal neurons inhibit?', 'Internal globus pallidus / substantia nigra pars reticulata', ['External globus pallidus only', 'Pontine nuclei'], 'The internal pallidum (GPi) and substantia nigra pars reticulata (SNr) provide inhibitory output to the thalamus.'),
        stop('What changes at the thalamus?', 'Inhibition from the output nuclei falls', ['Inhibition from the output nuclei rises', 'Excitation from the cerebellum disappears'], 'Inhibiting an inhibitory output releases its target from some inhibition. This is disinhibition.'),
        stop('Predict the effect on the selected motor circuit.', 'Thalamic excitation of motor cortex can increase', ['Thalamic excitation of motor cortex must cease', 'Spinal motor neurons lose all input'], 'With other inputs held constant, disinhibition can facilitate the selected motor program.')
      ]},
      {name:'Indirect pathway',start:'Motor cortex excites a population of indirect-pathway striatal neurons. Follow the changes relative to the circuit’s baseline.',steps:[
        stop('Which pallidal relay receives inhibition from these neurons?', 'External globus pallidus (GPe)', ['Internal globus pallidus only', 'Motor thalamus directly'], 'The indirect pathway first inhibits GPe. Its usual inhibitory projection to the subthalamic nucleus therefore weakens.'),
        stop('Which structure is disinhibited when GPe activity falls?', 'Subthalamic nucleus', ['Substantia nigra pars compacta', 'Cerebellar vermis'], 'Subthalamic neurons receive less inhibition from GPe, allowing their firing to increase.'),
        stop('How do subthalamic neurons affect the output nuclei?', 'They excite GPi / SNr', ['They inhibit GPi / SNr', 'They inhibit the motor thalamus directly'], 'The subthalamic projection to the output nuclei is excitatory.'),
        stop('Predict the change at the motor thalamus.', 'Stronger inhibition and less excitatory drive to cortex', ['Weaker inhibition and more drive to cortex', 'A switch from inhibitory output to glutamate release'], 'More GPi/SNr firing means greater inhibition of its thalamic targets. This circuit can suppress a competing program.')
      ]},
      {name:'Interrupt a connection',start:'In the indirect circuit, selectively reduce excitatory input from the subthalamic nucleus to GPi/SNr. Keep other inputs constant.',steps:[
        stop('What change would you expect in the output nuclei?', 'Their firing falls', ['Their firing rises', 'Their transmitter becomes excitatory'], 'Reducing excitatory drive tends to reduce activity in these inhibitory output neurons.'),
        stop('Predict the downstream thalamic response.', 'Thalamic firing can rise', ['Thalamic firing must fall', 'Thalamic neurons stop receiving cortical feedback'], 'Less inhibitory output permits more thalamic activity. The effect reverses across an inhibitory connection.')
      ]}
    ]
  },
  '14.3': {
    key:'brainstem-tracts',title:'Match brainstem motor pathways to movements',group:'Test a prediction',
    cases:[
      {name:'Turn toward a flash',start:'A light flashes beside the head. The superior colliculus integrates the orienting cue.',steps:[
        stop('Which descending pathway helps turn the head toward the cue?', 'Tectospinal tract', ['Reticulospinal tract', 'Vestibulospinal tract'], 'The superior colliculus lies in the midbrain tectum. Its descending output influences cervical motor circuits for head orientation.'),
        stop('Where is the most relevant spinal target?', 'Cervical circuits controlling neck muscles', ['Sacral circuits controlling the bladder', 'Thoracic sympathetic ganglia'], 'Neck movements orient the head toward salient events. Eye orientation also requires separate brainstem circuits.')
      ]},
      {name:'Prepare to lift an arm',start:'Before a quick arm raise, the trunk makes an anticipatory postural adjustment. A recording identifies input from the pontomedullary reticular formation.',steps:[
        stop('Which descending pathway carries this input?', 'Reticulospinal tract', ['Tectospinal tract', 'Rubrospinal tract'], 'Reticular formation outputs coordinate muscle tone, locomotion and posture, including preparation for a voluntary movement.'),
        stop('Which observation best fits this role?', 'Trunk muscles recruit as the arm prepares to rise', ['A flash activates rods in the retina', 'Taste input reaches the medulla'], 'Postural preparation can precede or accompany voluntary movement. Several descending systems can cooperate.')
      ]},
      {name:'Stabilize after a tilt',start:'A platform tilts the body. Vestibular receptors signal a change in head orientation to the vestibular nuclei.',steps:[
        stop('Which descending tract best fits the identified input?', 'Vestibulospinal tract', ['Rubrospinal tract', 'Tectospinal tract'], 'Vestibulospinal pathways influence neck and body musculature using information about head position and motion.'),
        stop('What output would support balance?', 'Recruit postural muscles to steady the body', ['Silence all limb extensors', 'Interrupt joint-position afferents'], 'Vestibular descending output helps adjust neck, trunk and limb activity as body orientation changes.')
      ]},
      {name:'Trace output from the red nucleus',start:'A tracer follows axons from the red nucleus in the midbrain toward cervical circuits involved in upper-limb control.',steps:[
        stop('Name this descending tract.', 'Rubrospinal tract', ['Reticulospinal tract', 'Vestibulospinal tract'], '“Rubro” refers to the red nucleus. Its fibers cross in the midbrain.'),
        stop('Which conclusion fits its role in adult humans?', 'It can contribute to upper-limb control alongside other pathways', ['It independently generates human gait', 'It supplies every motor neuron controlling a finger'], 'The human rubrospinal tract is comparatively small. Corticospinal and other descending pathways also shape movement.')
      ]}
    ]
  },
  '15.1': {
    key:'sympathetic-routes',title:'Trace a sympathetic fiber to its synapse',group:'Trace a pathway',
      figure:'15.3',
    cases:[
      {name:'Same-level chain relay',start:'Follow a sympathetic route to a sweat gland at the level where the preganglionic axon enters the trunk.',steps:[
        stop('Which branch takes the preganglionic fiber from the spinal nerve into the trunk?', 'White ramus communicans', ['Gray ramus communicans', 'Dorsal root'], 'The white ramus carries the myelinated preganglionic axon into the sympathetic trunk.'),
        stop('Where does this fiber release ACh at a neuronal nicotinic receptor?', 'Chain ganglion at the entry level', ['Celiac ganglion', 'Skin of the trunk'], 'The preganglionic axon synapses in a paravertebral ganglion at this level.'),
        stop('Which branch returns the postganglionic fiber to a spinal nerve?', 'Gray ramus communicans', ['White ramus communicans', 'Greater thoracic splanchnic nerve'], 'The postganglionic axon reaches the sweat gland through a peripheral nerve and releases ACh onto muscarinic receptors.')
      ]},
      {name:'Ascend the chain to the head',start:'Trace a sympathetic route from the upper thoracic cord to the pupil dilator. The preganglionic fiber has entered the chain.',steps:[
        stop('What does it do at the entry level?', 'Ascends through the chain', ['Synapses in a dorsal root ganglion', 'Exits in the greater splanchnic nerve'], 'The preganglionic axon travels superiorly in the trunk before synapsing. Other axons can descend to a different chain ganglion.'),
        stop('Which ganglion contains the relay for this route?', 'Superior cervical ganglion', ['Ciliary ganglion', 'Celiac ganglion'], 'The superior cervical ganglion is a sympathetic chain relay in the neck.'),
        stop('What reaches the iris from this sympathetic relay?', 'A postganglionic fiber traveling with carotid plexus pathways', ['A preganglionic vagal fiber', 'A circulating chromaffin cell'], 'Postganglionic sympathetic fibers ultimately reach the pupil dilator and release norepinephrine.')
      ]},
      {name:'Pass through the chain to the stomach',start:'A preganglionic sympathetic axon enters the trunk from a thoracic spinal nerve through a white ramus.',steps:[
        stop('At the chain ganglion, what happens on this foregut route?', 'The fiber passes through without synapsing', ['The fiber synapses and returns through a gray ramus', 'The fiber enters the dorsal root ganglion'], 'For this prevertebral route, the first motor neuron continues past the paravertebral ganglion.'),
        stop('Which nerve carries the preganglionic axon toward the abdomen?', 'Greater thoracic splanchnic nerve', ['Vagus nerve', 'Phrenic nerve'], 'Preganglionic fibers in the greater thoracic splanchnic nerve reach abdominal prevertebral ganglia.'),
        stop('Locate the ganglionic synapse on this route.', 'Celiac ganglion', ['Superior cervical ganglion', 'Dorsal root ganglion'], 'The celiac ganglion is a prevertebral relay serving foregut organs. ACh activates neuronal nicotinic receptors there.'),
        stop('Trace the final signal to the stomach.', 'Postganglionic fiber follows branches of the celiac artery', ['Preganglionic fiber follows a gray ramus to the stomach', 'Ventral root runs directly into the stomach wall'], 'The postganglionic axon reaches the foregut in a periarterial plexus. The relay and the target occupy different locations.')
      ]}
    ]
  },
  '16.4': {
    key:'interrupt-reflex',title:'Interrupt a stretch reflex',group:'Test a prediction',
    cases:[
      {name:'Knee · interrupt sensory input',start:'In this model the quadriceps spindle stretches normally, but its Ia signal is blocked before entering the spinal cord. The motor neuron, its axon, skeletal muscle and descending command are intact.',steps:[
        stop('Predict knee extension after a tendon tap and during a voluntary command.','The tap response is lost, but voluntary extension is possible',['Both responses must be lost','The tap works, but voluntary extension is lost'],'The tap needs spindle feedback to recruit the motor neuron. A descending command can still reach the same motor output.'),
        stop('Which recording would support the modeled interruption?','The spindle fires, but its tap signal fails to arrive in the cord',['The tap signal arrives normally and the quadriceps always contracts','All motor axons stop conducting even on a voluntary command'],'Comparing the spindle and the spinal input brackets the interrupted sensory connection.')
      ]},
      {name:'Knee · interrupt motor output',start:'Restore the Ia afferent. Now interrupt all motor axons carrying commands from quadriceps motor neurons to the muscle. Other pathways and the muscle itself are intact.',steps:[
        stop('Which response or recording should remain during the tap?','The spindle’s sensory volley still reaches the spinal cord',['The quadriceps contracts as strongly as before','Voluntary commands still produce full quadriceps extension'],'The sensory axon is intact, so the tap sends input centrally. The interrupted motor output prevents quadriceps contraction following either command.'),
        stop('The knee failed to extend in both knee trials. Which comparison distinguishes the two interruptions?','Arrival of tap input at the cord and contraction with voluntary drive',['The absent knee movement alone','The tendon that was tapped in both trials'],'The isolated sensory interruption spares voluntary contraction. The isolated motor interruption spares sensory arrival. An absent reflex alone cannot localize the interruption.')
      ]},
      {name:'New case · interpret ankle recordings',start:'In a simulated ankle stretch reflex the spindle fires after a tap. The sensory signal reaches the spinal cord. Motor neurons fire, yet the calf muscle receives no signal. When independently activated, the muscle contracts.',steps:[
        stop('Which connection should the student examine first?','Motor transmission between the firing motor neuron and the muscle',['The spindle’s ability to detect stretch','Entry of the sensory axon into the cord'],'Input and spinal motor firing were recorded. The failure lies farther downstream in this model. These findings alone do not distinguish a motor axon problem from failure of neuromuscular transmission.'),
        stop('Which new observation would help separate those last two possibilities?','Whether the impulse arrives at the motor terminal beside the muscle',['Whether the absent ankle movement can be seen again','Whether the tap occurred on the same ankle'],'A terminal recording tests delivery along the axon. If the impulse reaches the terminal, the next question concerns transmission to the muscle.')
      ]}
    ]
  },
  '16.5': {
    key:'ataxia-histories',title:'Separate localization from possible cause',group:'Interpret evidence',
    cases:[
      {name:'Sudden, one-sided change',start:'Case A. A fictional patient overshoots with the right hand despite adequate strength, vision and position sense. The change appeared suddenly an hour ago.',steps:[
        stop('Which observation helps localize the dysfunction?', 'Consistent right-sided dysmetria with prerequisites preserved', ['An hour has passed', 'The patient is right-handed'], 'Dysmetria with preserved strength and sensory input supports dysfunction of a cerebellar coordination circuit on the affected side.'),
        stop('Which interpretation of the timeline is justified?', 'An acute focal event is a concern and the cause needs further evaluation', ['The exam establishes hemorrhage', 'The exam establishes an inherited syndrome'], 'Sudden focal signs can accompany a vascular event. The coordination test alone cannot distinguish blocked blood flow from bleeding or other causes.')
      ]},
      {name:'Changes after an exposure',start:'Case B. A fictional patient shows dysmetria in both hands. Strength and position sense are intact. Unsteadiness began shortly after a medicine dose increase.',steps:[
        stop('Which feature raises a possible medication effect?', 'Timing of the dose change relative to onset', ['Dysmetria alone', 'Preserved grip force alone'], 'A close temporal association suggests an exposure worth investigating. The same coordination findings can occur from other causes.'),
        stop('Which additional evidence helps evaluate that explanation?', 'A verified medication timeline and assessment for competing causes', ['Repeating one reach establishes the drug as the cause', 'Handedness determines the drug effect'], 'A history can narrow the hypotheses. Coordination testing localizes a pattern and monitoring or additional evaluation helps establish its cause.')
      ]},
      {name:'Slow progression across generations',start:'Case C. A fictional patient has gradually worsening gait and bilateral dysmetria over years. A parent had a similar progressive condition.',steps:[
        stop('What does the family history add?', 'An inherited condition is a plausible hypothesis', ['It confirms a specific genetic variant', 'It proves a focal vascular injury'], 'A progressive pattern in relatives can support inherited ataxia. Many acquired conditions can also cause progressive symptoms.'),
        stop('What would best distinguish this from Case A?', 'Years of progression and a similarly affected relative', ['The presence of dysmetria alone', 'The ability to follow the test instructions'], 'Onset, distribution and family history help separate hypotheses when similar coordination findings appear in each case.')
      ]}
    ]
  }
};

export function mountNeuralReview(host, sectionId,store) {
  const station=neuralReviewStations[sectionId];
  const progress=openCaseProgress(station,store);
  host.innerHTML='<section class="ap2-guided neural-review"><h2></h2><label>Scenario <select data-neural-case></select></label><p data-neural-start></p><div data-neural-map></div><details data-neural-completed hidden><summary>Completed steps</summary><ol data-neural-trail></ol></details><div class="ap2-step"><p class="eyebrow" data-neural-position></p><h3 tabindex="-1"></h3><div class="ap2-answers" data-neural-choices></div><p role="status" data-neural-feedback></p><button type="button" data-neural-next hidden></button><button type="button" data-neural-repeat hidden>Practice this scenario again</button></div></section>';
  const pick=host.querySelector('[data-neural-case]'),trail=host.querySelector('[data-neural-trail]');
  const heading=host.querySelector('h3'),choices=host.querySelector('[data-neural-choices]');
  const note=host.querySelector('[data-neural-feedback]'),next=host.querySelector('[data-neural-next]');
  const repeat=host.querySelector('[data-neural-repeat]');
  const map=host.querySelector('[data-neural-map]'),history=host.querySelector('[data-neural-completed]');
  host.querySelector('h2').textContent=station.title;
  if(station.figure){
    const source=document.createElement('a');
    source.className='course-link';
    source.href='#ap2-lesson-'+sectionId+'/figures/'+station.figure;
    source.textContent='OpenStax Figure '+station.figure;
    host.firstElementChild.append(source);
  }
  station.cases.forEach((item,index)=>pick.add(new Option(item.name,String(index))));
  function render(focus=false){
    const caseIndex=progress.index,current=station.cases[caseIndex],run=progress.run,position=run.position;
    pick.value=String(caseIndex);
    const step=current.steps[position],answers=[step.right,...step.alternatives];
    const attempts=run.responses[position]||[],solved=attempts.includes(0);
    host.querySelector('[data-neural-start]').textContent=current.start;
    heading.textContent=step.prompt;
    const final=solved&&position===current.steps.length-1;
    host.querySelector('[data-neural-position]').textContent=final?'Scenario complete':'Step '+(position+1)+' of '+current.steps.length;
    history.hidden=!position&&!solved;
    trail.replaceChildren(...current.steps.slice(0,position+Number(solved)).map(s=>{
      const entry=document.createElement('li');entry.textContent=s.right;return entry;
    }));
    function hint(){
      if(sectionId==='13.2'){
        return [
          ['Trace the arrow leaving motor cortex. Stop at its first target, before the circuit reaches either output nucleus.',
           'Follow the branch that reaches the inhibitory output to the thalamus without a relay in GPe.',
           'If inhibitory neurons fire less, what happens to their target?',
           'Follow the excitatory arrow back to cortex after thalamic inhibition falls.'],
          ['Start with the striatal inhibitory projection in the indirect branch.',
           'Identify the structure normally receiving inhibition from GPe.',
           'Look at the arrowhead at the connection to the output nuclei.',
           'The output nuclei are inhibitory. Trace the effect of increasing their firing.'],
          ['Hold the remaining inputs constant and remove part of the excitatory drive.',
           'Follow the inhibitory projection beyond the output nuclei.']
        ][caseIndex][position];
      }
      if(sectionId==='15.1')return 'Trace one connection from the last highlighted structure. Pay attention to where the fiber synapses.';
      if(sectionId==='12.5')return 'Compare the resting voltage, the channel’s reversal potential and the firing threshold.';
      if(sectionId==='14.3')return 'Use the named origin of the signal and the movement described in the scenario.';
      if(sectionId==='16.4')return 'Follow the signal once from the spindle and once from voluntary drive. Which steps are shared, and where does each signal stop?';
      return 'Separate the observation that localizes the finding from evidence about the time course or possible cause.';
    }
    note.textContent=solved?step.explanation:attempts.length?hint():'';
    choices.replaceChildren();
    next.hidden=!solved;repeat.hidden=position===0&&!attempts.length;
    repeat.textContent='Start this scenario over';
    next.textContent=final?(caseIndex+1<station.cases.length?'Next scenario':'Check section recall'):'Next step';
    function choose(i,fromMap=false){
      if(progress.run.responses[position]?.includes(0))return;
      progress.answer(position,i);
      if(i){
        const btn=choices.querySelector('[data-answer-index="'+i+'"]');
        if(!fromMap&&btn)btn.disabled=true;
        note.textContent=hint();
        return;
      }
      render();next.focus({preventScroll:true});
    }
    showNeuralMap(map,sectionId,caseIndex,position+Number(solved),solved?null:correct=>choose(correct?0:answers.length,true));
    for(const i of shuffle(answers.map((_,i)=>i))){
      const choice=document.createElement('button');
      choice.type='button';choice.textContent=answers[i];choice.dataset.answerIndex=i;
      choice.disabled=solved||attempts.includes(i);
      if(i===0){choice.dataset.right='';if(solved)choice.classList.add('ap2-correct');}
      choice.onclick=()=>choose(i);
      choices.append(choice);
    }
    repeat.onclick=()=>{progress.reset();render(true);};
    next.onclick=()=>{
      if(!final)progress.advance(position+1);
      else if(caseIndex+1<station.cases.length)progress.select(caseIndex+1);
      else{location.hash='ap2-lesson-'+sectionId+'/check';return;}
      render(true);
    };
    if(focus)heading.focus({preventScroll:true});
  }
  pick.onchange=()=>{progress.select(Number(pick.value));history.open=false;render();};
  render();
}

