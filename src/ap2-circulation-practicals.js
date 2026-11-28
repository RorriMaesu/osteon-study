// Each step asks for a decision before exposing the next part of the path.
const step=(ask,right,other,why)=>({ask,right,options:[right,...other],why});
export const circulationPracticals={
  '17.10':{key:'secondary-hormones',title:'Match an organ, signal and effect',group:'Test a prediction',cases:[
    {name:'Iron availability',intro:'Iron stores are ample. Follow the signal that limits further iron entry into plasma.',steps:[
      step('Which organ releases the signal?','Liver',['Kidney','Thymus'],'Hepatocytes adjust hepcidin output in response to iron availability.'),
      step('Which signal rises?','Hepcidin',['Erythropoietin','Thymosins'],'Hepcidin reduces the amount of the iron exporter ferroportin on target cells.'),
      step('What follows at an intestinal cell or an iron-recycling macrophage?','Less iron enters plasma',['More erythroid precursors mature directly','More T cells differentiate directly'],'Less ferroportin means less iron exits these cells. Even with stimulation by EPO, marrow still needs an iron supply to make hemoglobin.')]},
    {name:'Reduced oxygen delivery',intro:'The kidney senses sustained lower oxygen delivery. Trace the response.',steps:[
      step('Which signal increases?','Erythropoietin',['Hepcidin','Thymosins'],'The kidney releases EPO in response to reduced oxygen availability.'),
      step('Where is the erythroid response?','Red bone marrow',['Thymic cortex','Liver iron stores'],'EPO supports survival and differentiation of red-cell precursors in marrow.')]},
    {name:'T-cell maturation',intro:'A developing T lymphocyte has entered the thymus.',steps:[
      step('Which hormone group is associated with its development?','Thymosins',['Erythropoietin','Hepcidin'],'Thymosins are among the signals associated with T-cell development and differentiation.')]},
  ]},
  '18.5':{key:'coagulation-pathways',title:'Trace coagulation to factor X',group:'Trace a pathway',figure:'18.14',cases:[
    {name:'Tissue factor route',intro:'Start where tissue factor is exposed to blood after vessel injury.',steps:[
      step('Which activated factor partners with tissue factor?','VIIa',['VIIIa','Xa'],'Tissue factor binds VIIa to initiate the extrinsic route.'),
      step('Which factor can this complex activate to enter the common pathway?','X',['Fibrinogen','II (prothrombin)'],'Tissue factor–VIIa can activate X to Xa. It also contributes to activation of IX.'),
      step('With Va, Xa promotes which conversion?','Prothrombin to thrombin',['Fibrin to fibrinogen','Collagen to tissue factor'],'Thrombin then cleaves fibrinogen to fibrin, which reinforces the platelet plug.')]},
    {name:'Intrinsic route',intro:'Factor IX has been activated on the way to the common pathway. Build the next complex.',steps:[
      step('Which cofactor joins IXa on a phospholipid surface?','VIIIa',['VIIa','Fibrin'],'IXa and its cofactor VIIIa form the intrinsic tenase complex in the presence of calcium.'),
      step('Which substrate does this complex activate?','Factor X',['Prothrombin','Fibrinogen'],'The intrinsic and tissue-factor routes both supply Xa to the common pathway.'),
      step('With very low factor VIII activity, which outcome is expected?','Less efficient thrombin generation and fibrin reinforcement',['Loss of the platelet adhesion receptor','Directly increased fibrin production'],'Initial platelet adhesion can occur even when the fibrin reinforcement produced downstream is impaired.')]},
  ]},
  '19.2':{key:'compare-heart-blocks',title:'Read three conduction strips',group:'Interpret evidence',figure:'19.25',cases:[]},
  '19.5':{key:'heart-tube-map',title:'Match the five heart tube regions',group:'Trace a pathway',figure:'19.36',cases:[]},
  '20.1':{key:'capillary-routes',title:'Trace flow through a capillary bed',group:'Trace a pathway',figure:'20.6',cases:[
    {name:'Perfused tissue',intro:'Enter at the arteriole. The local precapillary sphincters leading to the tissue are relaxed.',steps:[
      step('From the metarteriole, which route supplies the exchange network?','True capillaries',['Direct arteriovenous anastomosis','Vein of a different organ'],'Open sphincters permit blood to enter the thin-walled exchange vessels.'),
      step('Which activity increases as more true capillaries are perfused?','Exchange with nearby tissue',['Direct flow through a separate shunt only','Pumping by capillary smooth muscle'],'Recruiting exchange vessels increases perfused surface area and brings flowing blood close to more cells.')]},
    {name:'Local sphincters closed',intro:'Follow a cell already in the metarteriole. In this teaching bed the local entrances to true capillaries have closed.',steps:[
      step('Where does blood in the metarteriole continue?','Thoroughfare channel',['Closed true capillary entrance','Direct arteriovenous anastomosis'],'The metarteriole continues into the thoroughfare channel. The separate anastomosis starts upstream.'),
      step('Which vessel receives this flow?','Venule',['Feeding arteriole','Lymphatic capillary'],'The thoroughfare channel empties into the venule. Less flow through the exchange network reduces local exchange.')]},
    {name:'Separate direct connection',intro:'Begin upstream in the arteriole and bypass the entire metarteriole in this representative bed.',steps:[
      step('Which connection leads straight to the venule?','Arteriovenous anastomosis',['Precapillary sphincter','Thoroughfare channel'],'The separate anastomosis connects arteriole and venule directly. The thoroughfare channel is the distal continuation of the metarteriole.')]},
  ]},
  '20.4':{key:'shock-mechanisms',title:'Compare four causes of low perfusion',group:'Interpret evidence',cases:[]}
};

const ecg=circulationPracticals['19.2'];
const patterns=[
  ['A',[.4,1.3,2.2,3.1,4,4.9],[.68,1.58,2.48,3.38,4.28,5.18],'First-degree AV block','Every P is followed by a QRS at a fixed, prolonged interval of 0.28 s.'],
  ['B',[.36,1.20,2.04,2.88,3.72,4.56,5.40],[.52,1.36,3.04,3.88,5.56],'Second-degree AV block','Some P waves are followed by a QRS at a consistent interval and others have no ventricular response.'],
  ['C',[.28,1.04,1.80,2.56,3.32,4.08,4.84,5.60],[.54,1.90,3.26,4.62],'Third-degree AV block','The P waves and the slower QRS complexes each keep their own time. Their timing relative to each other varies.']
];
for(const [name,p,qrs,label,why] of patterns){
  const reversed=name==='B',a=reversed?'QRS complex':'P wave',b=reversed?'P wave':'QRS complex';
  ecg.cases.push({name:'Strip '+name,intro:'Read this six-second teaching strip. Identify both marked deflections, then compare atrial and ventricular timing.',waves:{p,qrs,reversed},steps:[
    step('Which deflection is marked A?',a,[b,'T wave'],a==='P wave'?'The small rounded P wave represents atrial depolarization.':'The sharp QRS complex represents ventricular depolarization.'),
    step('Which deflection is marked B?',b,[a,'T wave'],b==='P wave'?'B marks the small atrial deflection.':'B marks the rapid ventricular deflection.'),
    step('Which conduction pattern fits the whole strip?',label,patterns.map(v=>v[3]).filter(v=>v!==label),why)
  ]});
}
const regions=[
  ['Sinus venosus','Coronary sinus and smooth posterior right atrial wall','The left horn contributes to the coronary sinus and the right horn to the smooth inflow region of the right atrium.'],
  ['Primitive atrium','Trabeculated atrial tissue including the auricles','The primitive atrium contributes pectinate muscle territory in both adult atria.'],
  ['Primitive ventricle','Trabeculated left ventricle','The primitive ventricle supplies the trabeculated part of the left ventricle.'],
  ['Bulbus cordis','Trabeculated right ventricle','The proximal bulbus cordis gives rise to trabeculated right ventricular tissue. Its conus contributes to ventricular outflow regions.'],
  ['Truncus arteriosus','Proximal ascending aorta and pulmonary trunk','Partitioning the truncus produces separate systemic and pulmonary arterial outlets.']
];
circulationPracticals['19.5'].cases.push({name:'Inflow to outflow',intro:'Follow embryonic blood flow through the tube. Match each region to one representative adult derivative.',steps:regions.map(([name,right,why],i)=>step('What develops from the '+name.toLowerCase()+'?',right,[regions[(i+1)%5][1],regions[(i+3)%5][1]],why))});
const shock=[
  ['A','Substantial blood loss lowers venous return and stroke volume.','Hypovolemic','Reduced circulating volume limits ventricular filling.'],
  ['B','Blood volume is initially preserved. Severely weakened ventricular contraction lowers forward output.','Cardiogenic','Impaired pump function reduces cardiac output even with blood available to fill the heart.'],
  ['C','Extensive arteriolar dilation lowers systemic vascular resistance. The available volume no longer fills the expanded vascular space effectively.','Vascular (distributive)','Loss of vascular tone can lower pressure and impair tissue perfusion.'],
  ['D','Ventricular contraction is initially preserved, but a large blockage in the pulmonary circulation restricts forward flow.','Obstructive','A mechanical barrier reduces effective flow even though a loss of blood or primary pump failure did not initiate the change.']
];
for(const [name,intro,right,why] of shock)circulationPracticals['20.4'].cases.push({name:'Case '+name,intro,steps:[step('Which primary shock mechanism explains the low perfusion?',right,shock.map(row=>row[2]).filter(v=>v!==right),why)]});
