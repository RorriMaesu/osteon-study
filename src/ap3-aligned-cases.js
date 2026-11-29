import {select, table} from './ap3-labs-experiments.js';

// The next observation appears only after the learner submits the current decision.
const decision = (question, choices, why, hint) => ({question, choices, why, hint});
const record = (label, observation, steps) => ({label, observation, steps});

function comparison(section, title, intro, figure, cases) {
  return {
    section, title, intro, figure, rememberCase:true,
    controls:[select('trial','Case',cases.map(c=>c.label))],
    nextTrial:({trial})=>({trial:(Number(trial)+1)%cases.length}),
    run({trial}, responses=[]) {
      const item=cases[trial], step=item.steps[responses.length];
      return {...step, observation:table(item.label,['Observation'],[[item.observation]]),
        nextDecision:responses.length+1<item.steps.length?'Use the next piece of evidence':undefined,
        frames:[['Observation',item.observation],['Interpretation',step.why]]};
    },
  };
}

export const innate = comparison('21.2','Investigate an early tissue defense',
  'Track what happens at a body surface and just inside it on a first exposure.','21.14',[
  record('A small abrasion','Particles enter a shallow break in skin. Within minutes the local vessels widen and fluid accumulates.',[
    decision('What accounts most directly for the early swelling?',
      ['Increased permeability lets plasma fluid and proteins enter tissue','Newly made antigen-specific antibodies accumulate immediately','Keratin thickens the intact skin around the lesion'],
      'Inflammatory mediators increase local vascular permeability. Escaping fluid increases interstitial volume. Widening of vessels contributes to redness.',
      'Decide whether fluid is entering a vessel or leaving it. Think about the time available.'),
    decision('Neutrophils then cross the vessel wall. Which observation supports a direct role in local clearance?',
      ['Particles appear inside neutrophil phagocytic vesicles','A thicker keratin layer appears on distant skin','Antibody concentration in serum rises weeks later'],
      'Phagocytes engulf particles after leaving the blood. This evidence links recruitment to clearance in tissue.',
      'Look for the particles and the recruited cells in the same place.'),
  ]),
  record('An airway surface','A particle is caught in a mucus layer. Nearby cilia carry it toward the pharynx without a break in the epithelium.',[
    decision('Which defense accounts for this observation?',
      ['Physical trapping and mucociliary clearance','Neutrophil migration into damaged tissue','Antibody secretion by a newly expanded B-cell clone'],
      'Mucus traps material and coordinated ciliary motion transports it along the epithelial surface.',
      'Track the particle relative to the epithelial boundary.'),
    decision('If the cilia stop moving but mucus secretion continues, which early change follows?',
      ['Trapped material stays on the surface longer','Every particle immediately enters the bloodstream','Mucus stops binding particles because it requires blood flow'],
      'Trapping can persist when transport slows. The prolonged surface residence identifies the lost clearance step.',
      'Separate the job performed by mucus from the job performed by cilia.'),
  ]),
]);

export const surveillance = comparison('21.7','Compare donor and altered-self recognition',
  'Inspect the target cell, then change one contributor to immune recognition.','21.17',[
  record('Graft tissue','A donor and recipient share an ABO blood type. Their HLA molecules differ, and recipient T cells accumulate in graft tissue.',[
    decision('Which difference can still trigger a graft-directed response?',
      ['Donor HLA molecules can be recognized as foreign','Every ABO match also guarantees an HLA match','Donor hemoglobin must act as the only tissue antigen'],
      'HLA and ABO are distinct antigen systems. Recipient T cells can recognize donor antigens even in an ABO-compatible graft.',
      'Which molecular markers were compared on red cells, and which differ on graft cells?'),
    decision('In this comparison, only recipient T-cell activation falls. What should happen to the T-cell component of graft injury?',
      ['It should decrease','It should increase because HLA differences disappear','It must remain identical because ABO compatibility fixes it'],
      'Reducing activation limits T-cell effector activity. Other forms of immune injury can still occur.',
      'Hold the graft constant and trace the effect of changing the responding cells.'),
  ]),
  record('Altered self','A transformed cell displays an unusual peptide on MHC I. A CD8 T cell recognizes the peptide–MHC complex.',[
    decision('Which finding would support specific cytotoxic recognition?',
      ['The matching CD8 clone kills cells presenting that peptide','All red cells of the same ABO type are destroyed','A surface mucus layer traps the transformed cell'],
      'A cytotoxic T cell can recognize a specific peptide presented on MHC I and induce target-cell death.',
      'Identify what the receptor on the responding lymphocyte can bind.'),
    decision('The altered cell now loses most MHC I. What comparison is most accurate?',
      ['Peptide-specific CD8 recognition falls and an inhibitory signal to NK cells may fall','CD8 recognition increases because free peptide replaces MHC I','NK cells must ignore every cell with reduced MHC I'],
      'Loss of MHC I reduces presentation to CD8 cells. It can also reduce inhibition of NK cells, whose response depends on the balance of activating and inhibitory signals.',
      'Consider separately what CD8 cells recognize and what normally inhibits NK cells.'),
  ]),
]);

export const digestion = comparison('23.2','Test a digestive stimulus and response',
  'Follow a local change and distinguish its mechanical effect from a hormonal or neural response.','23.6',[
  record('Intestinal stretch','A short segment of intestine distends around a bolus. Enteric neurons respond and a coordinated contraction develops behind the bolus with relaxation ahead.',[
    decision('Which movement follows from this pattern?',
      ['Net propulsion toward the relaxed segment','Mixing at one site without net travel','Absorption through epithelial transporters alone'],
      'A contraction behind the material and relaxation ahead support peristaltic propulsion.',
      'Which direction offers the bolus less resistance?'),
    decision('A second preparation alternates contractions at nearby sites. A dye bolus mixes and travels very little. Which action explains the observation?',
      ['Segmentation increases contact with the mucosa','Peristalsis rapidly carries the bolus forward','Digestive enzymes alone move the bowel wall'],
      'Segmental contractions mix luminal contents locally. Mixing and net forward propulsion produce different dye trajectories.',
      'Compare changes in the spread of the dye with movement of its center.'),
  ]),
  record('Duodenal acidity','The pH of arriving chyme falls in the duodenum. The amount and composition of food arriving initially stay the same.',[
    decision('Which endocrine signal responds especially to this change?',
      ['Secretin release from duodenal S cells','Insulin release triggered directly by lumen pressure','Atrial natriuretic peptide release from intestinal muscle'],
      'Acid in the duodenum promotes secretin release. This signal helps coordinate neutralization downstream of the stomach.',
      'Identify the chemical change detected by the intestinal lining.'),
    decision('Pancreatic ducts respond and flow into the duodenum continues. Which paired observation fits?',
      ['More bicarbonate delivery and a rise in luminal pH','More hydrochloric acid delivery and a rise in luminal pH','Less buffering and a fall in acidity'],
      'Bicarbonate-rich ductal secretion buffers incoming acid and moves luminal pH toward neutral.',
      'Determine which secretion can consume added hydrogen ions.'),
  ]),
]);

export const coupling = comparison('24.1','Trace matter and energy through a reaction',
  'Distinguish material substrates from energy carriers and identify a reaction that can drive cellular work.','24.3',[
  record('Building a peptide','A cell links amino acids into a longer peptide. It spends energy to activate amino acids and to carry out translation.',[
    decision('Which statement tracks matter correctly?',
      ['Amino acids supply the growing chain’s residues','ATP supplies all the chain’s amino acid residues','An enzyme becomes the entire product'],
      'This anabolic process joins amino acid building blocks. ATP and GTP use supports steps of assembly.',
      'Follow the atoms in the growing chain separately from the energy carriers.'),
    decision('Which coupled event can make an energy-requiring step proceed?',
      ['The machinery couples the step to nucleotide triphosphate use','An enzyme reverses the overall energy difference by itself','An unrelated reaction releases heat far from the cell'],
      'Energy coupling links a favorable chemical change to a specific energy-requiring step. A catalyst lowers the activation barrier.',
      'Which option connects the energy source directly to the reaction?'),
  ]),
  record('Building an ATP supply','Substrate breakdown releases energy. A cell captures some in phosphorylated ATP and in reduced carriers.',[
    decision('Which change is a direct example of energy capture?',
      ['A coupled step forms ATP from ADP and phosphate','A monomer spontaneously doubles in mass','ATP hydrolysis directly forms a second ATP without input'],
      'Energy from a coupled pathway can drive phosphorylation of ADP. Some released energy also appears as heat.',
      'Which direction of the ATP–ADP cycle stores transferable chemical energy?'),
    decision('Later a membrane pump hydrolyzes ATP. What observation demonstrates coupling to work?',
      ['Solute moves against its electrochemical gradient as the pump cycles','All solute moves only downhill through open channels','The pump changes the equilibrium of every reaction in the cell'],
      'ATP binding and hydrolysis drive changes in pump conformation that couple chemical energy to transport.',
      'Look for a transport change that requires an energy input.'),
  ]),
]);

export const glucose = comparison('24.2','Trace glucose carbon and electron transfer',
  'Choose a tracer or a change in oxygen availability. Distinguish a carbon product from an electron acceptor.','24.4',[
  record('Carbon tracer','A muscle cell supplied with oxygen takes up glucose with labeled carbon atoms. Track the label from cytosol to mitochondria.',[
    decision('Where can labeled carbon first be found at the end of glycolysis?',
      ['Pyruvate in the cytosol','Oxygen in the mitochondrial inner membrane','Water formed at the end of the respiratory chain'],
      'Glycolysis rearranges glucose into two three-carbon pyruvates in the cytosol.',
      'Follow carbon atoms through the first pathway before crossing a mitochondrial membrane.'),
    decision('During subsequent aerobic metabolism, how can glucose carbon leave as gas?',
      ['Decarboxylation during pyruvate oxidation and the citric acid cycle releases CO₂','Oxygen gains electrons and becomes CO₂ without a carbon source','ATP synthase converts protons directly to CO₂'],
      'Carbon-containing substrates release CO₂ during mitochondrial processing. Oxygen accepting electrons forms water.',
      'Which product needs a carbon atom as well as oxygen?'),
  ]),
  record('Oxygen removed','Oxygen becomes unavailable to an otherwise viable skeletal muscle cell for a short interval. Glucose and ADP remain available.',[
    decision('Which process immediately loses its terminal electron acceptor?',
      ['The mitochondrial respiratory chain','Cytosolic glucose phosphorylation itself','Lactate formation from pyruvate'],
      'Oxygen accepts electrons at the end of the respiratory chain. Its absence limits oxidative phosphorylation.',
      'Identify the process in which electrons ultimately reduce oxygen to water.'),
    decision('Under those conditions, what can support continued ATP production by glycolysis?',
      ['Reducing pyruvate to lactate regenerates cytosolic NAD⁺','Lactate formation creates oxygen for the respiratory chain','The citric acid cycle replaces oxygen with ATP synthase'],
      'Regeneration of NAD⁺ permits glycolysis to continue generating ATP by substrate-level phosphorylation.',
      'Which oxidized carrier must be available to sustain glycolysis?'),
  ]),
]);

export const fertilization = comparison('28.1','Reconstruct the sequence of fertilization',
  'Follow events in the uterine tube. Change one step and identify a consequence downstream.','28.2',[
  record('Approach to fusion','A capacitated sperm reaches the coverings of a secondary oocyte. The two plasma membranes have not touched.',[
    decision('Which sequence can bring the sperm membrane into contact with the oocyte membrane?',
      ['Acrosomal changes and passage through the coverings precede membrane contact','Oocyte cleavage precedes sperm passage','The cortical response must first digest an opening for the first sperm'],
      'A capacitated sperm can undergo the acrosomal reaction and traverse the oocyte coverings before membrane fusion.',
      'Locate each membrane relative to the zona pellucida.'),
    decision('Suppose the coverings cannot be penetrated. Which downstream event then lacks its normal sperm trigger?',
      ['Oocyte activation and cortical granule release following fusion','Earlier sperm capacitation','Earlier sperm transport through the uterus'],
      'A failure before membrane contact prevents fusion and the usual downstream activation signal.',
      'Find the first event on the oocyte side of the fusion step.'),
  ]),
  record('After fusion','One sperm has fused with the oocyte. In this example the cortical granules fail to release their contents.',[
    decision('Which protection is impaired?',
      ['Changes to the zona pellucida that help block additional sperm','Capacitation of the first sperm before it reached the oocyte','Production of all sperm by the testes'],
      'Cortical granule release changes the egg coverings and helps prevent polyspermy after fusion.',
      'Distinguish a process completed by the first sperm from a change affecting later arrivals.'),
    decision('Which finding distinguishes this case from complete failure of sperm penetration?',
      ['One fusion event occurred and additional sperm may still gain access','The first sperm never crossed the zona','Cleavage had to occur before either sperm arrived'],
      'Membrane fusion precedes the cortical response. A failed block to further sperm is downstream of penetration and fusion.',
      'Work forward from the first observed contact rather than starting at cleavage.'),
  ]),
]);

export const fetalDevelopment = comparison('28.3','Follow fetal circulation and maturation',
  'Trace the prenatal circulation and use a developmental date with its stated reference point.','28.17',[
  record('Return from the placenta','Placental exchange has just raised the oxygen content of fetal blood. The lungs are fluid-filled and the placenta remains connected.',[
    decision('Which path carries a portion of this returning blood past the liver toward the heart?',
      ['Umbilical vein → ductus venosus → inferior vena cava','Umbilical arteries → ductus arteriosus → portal vein','Maternal vein → direct opening into the fetal right atrium'],
      'The umbilical vein carries returning fetal blood. Some passes through the ductus venosus toward the inferior vena cava while some perfuses the liver.',
      'Use direction relative to the fetal heart to distinguish an umbilical vein from an artery.'),
    decision('What evidence distinguishes placental exchange from direct mixing of the two circulations?',
      ['Maternal blood surrounds villi while fetal blood travels in villous capillaries','Both streams normally travel through a single open vessel','Fetal lungs receive inhaled oxygen from the mother'],
      'Solutes cross the placental barrier between adjacent circulations. Maternal blood bathes the villi.',
      'Identify the boundary separating blood inside a villous vessel from blood outside the villus.'),
  ]),
  record('Developmental clock','A specimen is 10 weeks after fertilization. Organ primordia formed earlier and the tissues are growing and differentiating.',[
    decision('Which placement and process fit this specimen?',
      ['Fetal period with growth and maturation','Early embryonic cleavage before implantation','Birth with separation of the placenta'],
      'The fetal period begins in week 9 after fertilization. Existing structures continue to grow and differentiate.',
      'Read what the time is measured from before choosing a developmental period.'),
    decision('Using the usual two-week dating offset, what gestational age corresponds to this observation?',
      ['About 12 weeks from the last menstrual period','About 8 weeks from the last menstrual period','Exactly 10 weeks by either dating system'],
      'The usual obstetric clock starts around two weeks earlier than fertilization. Actual cycle timing varies.',
      'Which of the two clocks starts earlier?'),
  ]),
]);

const pressureTrials = ['Increase perfusion pressure','Decrease perfusion pressure','Change tubular salt delivery'];

export const autoregulation = {
  section:'25.7', title:'Test renal autoregulation', figure:'25.13', rememberCase:true,
  intro:'Change one condition in a teaching model. The pressure trials isolate the myogenic response. All flow and filtration values are illustrative percentages of baseline.',
  controls:[select('trial','Condition',pressureTrials)],
  nextTrial:({trial})=>({trial:(Number(trial)+1)%pressureTrials.length}),
  run({trial}, responses=[]) {
    const stage=responses.length;
    if(Number(trial)===2){
      const items=[
        decision('More NaCl reaches the macula densa. Which local response tends to reduce filtration?',
          ['Increased afferent arteriolar resistance','Decreased afferent arteriolar resistance','Insertion of collecting-duct water channels alone'],
          'Increased salt delivery can signal the afferent arteriole to constrict and limit glomerular pressure.',
          'Identify the sensor in the tubule and the resistance vessel supplying the glomerulus.'),
        decision('Which observation distinguishes this feedback from a purely myogenic response?',
          ['The change follows tubular salt delivery despite constant arterial pressure','Arterial pressure stretched the vessel before tubular delivery changed','Every vessel dilated at once'],
          'Tubuloglomerular feedback depends on a tubular signal. Myogenic feedback responds to stretch of vascular smooth muscle.',
          'Which variable did this trial hold fixed?'),
      ];
      const step=items[stage];
      return {...step,observation:table('Tubular stimulus',['Held fixed','Changed'],[['Perfusion pressure','NaCl delivery to the macula densa rises']]),
        nextDecision:stage===0?'Identify the evidence':undefined,frames:[['Sensor','The macula densa samples tubular fluid.'],['Response',step.why]]};
    }
    const up=Number(trial)===0,sign=up?1:-1;
    const base=100,pressure=base+sign*15,late=base+sign*2,initialGfr=base+sign*12,lateGfr=base+sign;
    const samples=[
      ['Before',base,base,base,base,base],
      ['Immediately after',pressure,pressure,pressure,initialGfr,initialGfr],
      ['During response',pressure,base+sign*7,pressure,base+sign*5,initialGfr],
      ['Stabilized',pressure,late,pressure,lateGfr,initialGfr],
    ];
    const traces=table('Matched trials · flow and GFR as % of baseline',
      ['Stage','Pressure (mmHg)','Flow · active','Flow · disabled','GFR · active','GFR · disabled'],samples);
    const plot={x:'Observation stage (0–3)',y:'Flow (% of baseline)',ymin:80,ymax:120,series:['Myogenic response active','Myogenic response disabled'],
      rows:samples.map((row,i)=>[i,row[2],row[3]])};
    const start=table('Pressure step within the autoregulatory range',['Baseline pressure (mmHg)','New pressure (mmHg)','Baseline flow and GFR'],[[base,pressure,'100% in both trials']]);
    const steps=[
      decision('Pressure changes from 100 to '+pressure+' mmHg. How should the afferent arteriole respond after the initial pressure change?',
        up?['Stretch increases and the arteriole constricts','Stretch increases and the arteriole dilates','Stretch disappears and diameter stays fixed']:
          ['Stretch decreases and the arteriole dilates','Stretch decreases and the arteriole constricts','Stretch increases and diameter stays fixed'],
        up?'Stretch triggers myogenic contraction, increasing inflow resistance.':'Reduced stretch relaxes smooth muscle and lowers inflow resistance.',
        'Consider whether the supplying smooth muscle experiences more or less stretch.'),
      decision('After the initial '+(up?'rise':'fall')+', how should flow and filtration change as the myogenic response takes effect?',
        up?['Both fall toward baseline','Both rise farther above baseline','Both instantly become zero']:
          ['Both rise toward baseline','Both fall farther below baseline','Both instantly become zero'],
        'Changing afferent resistance opposes the pressure disturbance. Compensation limits the change and can be incomplete.',
        'If resistance changes, can the same pressure disturbance continue to drive the same change in flow?'),
      decision('At '+pressure+' mmHg, which pair of stabilized measurements supports autoregulation?',
        ['Active flow is '+late+'% and active GFR is '+lateGfr+'%, both closer to 100% than the disabled values',
          'Disabled flow is '+pressure+'%, proving resistance was adjusted in that trial',
          'Both trials start at 100%, proving both compensate equally'],
        'Compare matched endpoints. Active flow settles at '+late+'% versus '+pressure+'% with the response disabled. Active GFR settles at '+lateGfr+'% versus '+initialGfr+'%.',
        'Compare distances from baseline at the last stage, then check that arterial pressure is the same across the trials.'),
    ];
    const step=steps[stage];
    return {...step,observation:stage===2?traces:start,plot:stage===2?plot:undefined,
      result:stage===1?traces:undefined,plotAfter:stage===1?plot:undefined,
      nextDecision:['Predict the stabilized response','Interpret the traces'][stage],
      frames:stage===0?[['Before','The pressure step starts from 100 mmHg.'],['Afferent response',step.why]]:
        samples.map(([label,mm,flow,off,gfr,offGfr])=>[label,mm+' mmHg. Active versus disabled flow: '+flow+'% versus '+off+'%. GFR: '+gfr+'% versus '+offGfr+'%.'])};
  },
};

export const alignedActivities=[innate,surveillance,digestion,coupling,glucose,autoregulation,fertilization,fetalDevelopment];


