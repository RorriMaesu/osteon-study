const textbook='OpenStax A&P 2e, Fig. 4.15. Micrographs © 2012 Regents of the University of Michigan Medical School. Adapted crops.';
const image=(file,width,height,box,description,credit)=>({file,width,height,box,description,credit});
const ct=(slice,box,description)=> image('assets/foundations/axial-brain-ct'+(slice===20?'':'-'+slice)+'.png',646,468,box,description,'Mikael Häggström, MD · CT of a normal brain, axial '+slice+' · CC0. The sagittal localizer shows the section level.');
const tissue=(box,description)=> image('assets/foundations/chapter4/figure-4-15.webp',1972,1372,box,description,textbook);
const prompt=(text,choices,key,explain)=>({text,choices,key,explain});
const orientation={
  id:'axial-levels', label:'Read axial sections', title:'Locate a transverse section',
  cases:[
    {name:'Ventricular level', evidence:'The yellow line on the side view passes through the center of the head. The axial view is displayed as if you are looking up from the patient’s feet, with the face toward the top.',
      art:ct(20,[350,170,296,298],'Sagittal locator with the section line through the central brain.'),
      resultArt:ct(20,[8,30,345,428],'Axial CT near the lateral ventricles. The front of the head is at the top.'),
      hint:'Face the same direction as an observer standing at the foot of a supine patient. Compare the two sides from there.',
      questions:[prompt('Where will the patient’s left hemisphere appear?',['Left side of the image','Right side of the image','Top of the image'],1,'In this radiological display patient left appears on image right.'),prompt('Which direction on this image is anterior?',['Toward the bottom','Toward the left edge','Toward the top'],2,'The forehead lies toward the top. The sagittal locator shows the face at its left.')],overlay:'Anterior ↑ · Patient right on image left · Patient left on image right'},
    {name:'Move the plane lower',evidence:'The locator now passes through the nasal cavity and posterior fossa, well below the preceding level. Predict the structures in the new axial section before opening it.',
      art:ct(30,[350,170,296,298],'Sagittal locator with the yellow line at the skull base.'),
      resultArt:ct(30,[8,10,345,445],'Axial section through the skull base with paired cerebellar hemispheres behind the brainstem.'),
      hint:'Look behind the brainstem on the locator. Is the plane below or above the tentorium?',
      questions:[prompt('Which paired structures will occupy much of the posterior part of this slice?',['Frontal horns of the lateral ventricles','Cerebellar hemispheres','Superior frontal gyri near the vertex'],1,'The plane crosses both halves of the cerebellum in the posterior fossa.'),prompt('Where will the left member of that pair appear?',['On image right, toward the back','On image left, toward the face','On the midline only'],0,'The left cerebellar hemisphere lies toward the posterior part of image right.')],overlay:'Anterior ↑ · Posterior fossa toward bottom'},
    {name:'Move the plane higher',evidence:'The locator cuts above the bodies of the lateral ventricles. The yellow line is now closer to the top of the skull.',
      art:ct(11,[350,170,296,298],'Sagittal locator with the section line above the ventricular bodies.'),resultArt:ct(11,[8,30,345,428],'Axial section showing the two cerebral hemispheres and their surface sulci.'),
      hint:'Compare the section line to the cerebellum and the upper surface of the cerebrum.',
      questions:[prompt('Which finding fits this level?',['A large posterior fossa filled by the cerebellum','Paired maxillary sinuses beside the nasal cavity','Cerebral hemispheres separated by the longitudinal fissure'],2,'The high section crosses the cerebral hemispheres. The midline fissure and cortical sulci are visible.'),prompt('How did the plane move from the previous section?',['Inferiorly','Superiorly','From anterior to posterior'],1,'The slices are transverse at different superior–inferior levels in one CT series.')],overlay:'Anterior ↑ · Midline between the hemispheres'}
  ]
};
const changes=['Shrinks','Stays at starting volume','Swells'];
export function relativeVolume(cell,added,permeant){
  return {initial:cell/(cell+added),later:permeant?1:cell/(cell+added)};
}
function bath(name,added,permeant){
  const value=relativeVolume(300,added,permeant);
  return {name,evidence:'A cell starts with 300 mOsm/L of trapped solute. The large bath contains 300 mOsm/L of impermeant solute plus '+added+' mOsm/L of solute X. '+(permeant?'X can cross the membrane, much more slowly than water.':'X cannot cross the membrane.')+' Assume ideal solutions and a constant external concentration.',
    hint:'Before X has time to move, compare total osmolarity. For the final state, compare only solutes that can sustain a concentration difference.',
    questions:[prompt('What happens to the cell shortly after immersion?',changes,0,'Water leaves initially because the bath has the higher total osmolarity.'),prompt('After equilibration, how does its volume compare with its starting volume?', ['Smaller than at the start','Returns to the starting volume','Larger than at the start'],permeant?1:0,permeant?'X equilibrates across the membrane. The equal concentrations of trapped solutes allow water to return.':'The added solute remains outside. Water loss concentrates trapped solute inside until water is at equilibrium.')],
    measures:[['Start',100],['After rapid water shift',Math.round(100*value.initial)],['After equilibration',Math.round(100*value.later)]]};
}
const baths={id:'osmotic-time',label:'Predict cell volume',title:'Follow water before and after solute movement',cases:[bath('Impermeant X',100,false),bath('Permeant X',100,true),bath('New bath · slower permeant solute',200,true),bath('New bath · trapped solute',200,false)]};
const tissueTypes=['Dense irregular connective tissue','Adipose tissue','Dense regular connective tissue'];
const fiberLoads=['Pulls from several directions','Pull chiefly along one fiber axis','Compression from trapped fluid'];
const collagen={id:'collagen-evidence',label:'Identify tissue evidence',title:'Which fibers carry the load?', cases:[
 {name:'Field A',art:tissue([1360,48,555,475],'Broad, gently wavy pink bands run side by side. Scattered elongated dark nuclei lie between bands.'),evidence:'Examine the bundles across the field. Choose their arrangement and predict the direction of tension the tissue can best resist.',
 hint:'Compare several broad pink bands with one another. The small dark profiles are nuclei.',
 questions:[prompt('Identify the tissue.',tissueTypes,2,'This is dense regular connective tissue, typical of a tendon.'),prompt('Which visible feature supports your identification?',['Hollow round cell profiles','Wavy bundles with a common axis','Thick bundles crossing at different angles'],1,'Collagen bundles run approximately parallel across this field.'),prompt('Which tensile loading does this arrangement suit?',fiberLoads,1,'Parallel collagen is especially effective against pulls along its length.')]},
 {name:'Field B',art:tissue([1360,763,555,470],'Thick pink-stained bundles follow several paths. Some are cut obliquely and others lengthwise.'),evidence:'This second textbook field is a different tissue specimen. Compare the directions of separate bundles.',
 hint:'Trace one broad bundle partway through the field and compare its direction with a neighboring bundle.',
 questions:[prompt('Identify the tissue.',tissueTypes,0,'Dense irregular connective tissue has interwoven collagen. The dermis is a familiar example.'),prompt('Which visible feature supports your identification?',['Crossing bundles with varied orientations','Empty round lipid spaces','Uniformly parallel collagen throughout'],0,'Several bundle directions are visible within the same field.'),prompt('Which tensile loading does this arrangement suit?',fiberLoads,0,'Interwoven bundles resist pulls applied in multiple directions.')] }
]};
const regionNames=['Region A','Region B','Region C'];
const collagenMarks=[
  {points:[[1510,158],[1667,269],[1793,341]],key:0,description:'A ends on a broad pink band. B and C end on small dark elongated profiles.'},
  {points:[[1474,1138],[1675,1128],[1654,938]],key:1,description:'A ends on a narrow dark profile. B ends on a broad orange band. C ends in a pale space between profiles.'}
];
collagen.cases.forEach((field,index)=>{
  const marks=collagenMarks[index];
  field.pins=marks.points;field.pinQuestion=1;
  field.art.description+=' '+marks.description;
  field.questions[1]=prompt('Which pointer ends inside a broad collagen bundle?',regionNames,marks.key,index?'B ends in collagen. Neighboring bundles take different directions through the field.':'A ends on collagen. The broad bands run along a shared axis. The darker narrow profiles are nuclei.');
});
const modelCredit='Osteon views of the registered Z-Anatomy skeleton (Gauthier Kervyn and contributors), derived from BodyParts3D. CC BY-SA 4.0.';
const patella=image('assets/foundations/posterior-patella.webp',800,510,[0,0,800,510],'Posterior right patella. A is at the tapering inferior tip, B on a broad smooth facet, C at the superior rim.',modelCredit);
const femur=image('assets/foundations/anterior-distal-femur.webp',800,510,[0,0,800,510],'Anterior right distal femur, viewed slightly from below. A is on the shaft, B on the outer side, C on the central joint-facing groove.',modelCredit);
const knee={id:'knee-evidence',label:'Knee in another view',title:'Find the opposing joint surfaces',cases:[
  {name:'Patella alone',evidence:'The patella has been removed from the joint and turned to show its posterior side. Locate one facet that glides against the femur.',art:patella,
    pins:[[438,450],[277,214],[402,45]],hint:'Distinguish the wide joint-facing facets from the base and the pointed apex.',
    questions:[prompt('Which marked region meets the femur?',['Region A','Region B','Region C'],1,'B marks a posterior articular facet. The apex and superior rim are attachment regions.') ]},
  {name:'Femur alone',evidence:'The patella is now hidden. Inspect the same joint from the opposite side of the space. Where does the patella glide?',art:femur,
    pins:[[358,96],[568,332],[398,347]],hint:'Follow the anterior groove where the distal condyles meet. The shaft lies above the joint.',
    questions:[prompt('Which marked region is the opposing articular surface?',['Region A','Region B','Region C'],2,'C marks the patellar surface of the anterior distal femur.'),prompt('Which relationship accounts for this contact?',['The patellar ligament inserts on the femoral shaft','The patella tracks in the anterior femoral groove','The patella articulates directly with the tibial plateau'],1,'The posterior articular facets of the patella track against the anterior distal femur. The patellar ligament connects the apex to the tibial tuberosity.')]}
]};
export const foundationEvidence={'1.6':orientation,'1.7':orientation,'2.4':baths,'3.1':baths,'4.3':collagen,'5.1':collagen,'8.4':knee,'9.6':knee};

