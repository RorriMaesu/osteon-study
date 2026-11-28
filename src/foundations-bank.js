import {author} from './question-author.js';
import {objectiveChecks} from './foundations-objective-checks.js';
import {systemQuestions} from './foundations-systems.js';
import skin from './foundations-skin-data.json' with {type:'json'};
import cellTissue from './foundations-cell-bank.json' with {type:'json'};
import imported from './foundations-import.json' with {type:'json'};
const {items,m,t,x}=author();

m('1.6',1,'In an anterior view, a marker appears on the viewer’s left. Which side of the subject is marked?','The subject’s right',['The subject’s left','Always the midline','The posterior side'],'In an anterior view, the subject faces the observer, so the subject’s right appears on the observer’s left.');
t('1.6',1,'What is the anatomical term for lying face down?','Prone',['Prone position'],'Prone is face down. Anatomical position remains the fixed reference for directional terms.');
x('1.6',2,'Match the regional or directional term to its meaning.',[['Brachial','Arm'],['Antebrachial','Forearm'],['Proximal','Nearer the limb attachment'],['Superficial','Closer to the body surface']],'Regional names identify areas; directional words describe a comparison or position.');
m('1.6',2,'Relative to the elbow, how is the wrist positioned?','Distal',['Medial','Proximal','Superior'],'The wrist is farther from the limb’s point of attachment to the trunk than the elbow.');
x('1.6',3,'Match each plane with the portions it separates.',[['Sagittal','Right and left'],['Frontal','Anterior and posterior'],['Transverse','Superior and inferior']],'Plane names depend on the portions produced by the cut, independent of how the image is displayed.');
m('1.6',3,'A vertical cut separates unequal right and left portions. Which plane does it follow?','Parasagittal',['Midsagittal','Frontal','Transverse'],'A parasagittal cut is offset from the midline. A midsagittal cut follows the midline and separates equal right and left portions.');
m('1.6',4,'Which paired subdivisions belong to the posterior body cavity?','Cranial and vertebral cavities',['Thoracic and abdominal cavities','Pleural and pericardial cavities','Abdominal and pelvic cavities'],'The cranial cavity houses the brain and the vertebral canal houses the spinal cord. Both are posterior.');
t('1.6',4,'What muscular boundary separates the thoracic and abdominopelvic cavities?','Diaphragm',['Thoracic diaphragm'],'The diaphragm separates the thoracic compartment above from the abdominopelvic compartment below.');
m('1.6',5,'Which serous layer covers the lung surface directly?','Visceral pleura',['Parietal pleura','Visceral pericardium','Parietal peritoneum'],'Visceral pleura adheres to the lung. Parietal pleura lines the chest wall and other boundaries of the pleural cavity.');
t('1.6',5,'Name the serous layer that lines a cavity wall.','Parietal layer',['Parietal serosa','Parietal membrane','Parietal'],'Parietal refers to the cavity wall. The visceral layer is the organ-facing layer.');
const aliases={Tissue:['Tissue level'],Organ:['Organ level'],Physiology:['Human physiology'],'Backward flow':['Backflow','Regurgitation'],'Plasma membrane':['Cell membrane'],'Pressure gradient':['Pressure difference'],Sensor:['Receptor'],'Positron emission tomography':['PET','PET scan'],'Valence electrons':['Valence electron'],'Ionizing radiation':['Ionising radiation'],Two:['2'],Four:['4'],Phospholipids:['Phospholipid'],Monosaccharides:['Monosaccharide'],'Hydrogen bond':['Hydrogen bonding'],'Hydrogen ion':['H+','Proton'],'Nucleic acids':['Nucleic acid'],'Rough endoplasmic reticulum':['Rough ER','RER'],'Golgi apparatus':['Golgi body','Golgi complex'],Microtubules:['Microtubule'],Histones:['Histone'],Introns:['Intron'],Cyclins:['Cyclin'],'Mitochondrion':['Mitochondria'],'Nuclear pores':['Nuclear pore complexes','Nuclear pore'],'Transfer RNA':['tRNA'],'Spindle assembly checkpoint':['Spindle checkpoint','M checkpoint'],'S phase':['Synthesis phase'],'Totipotency':['Totipotent'],'Multipotency':['Multipotent'],'Epithelial tissue':['Epithelium'],'Neuroglia':['Glia','Glial cells'],'Hemostasis':['Haemostasis'],'Apoptosis':['Programmed cell death'],'Epidermis and dermis':['Dermis and epidermis'],'Stratum basale':['Basal layer','Stratum germinativum'],Hypodermis:['Subcutaneous layer','Subcutis'],Keratinocyte:['Keratinocytes'],Melanocytes:['Melanocyte'],'Eccrine sweat gland':['Eccrine gland','Merocrine sweat gland'],UVB:['UV-B','Ultraviolet B'],'Partial thickness':['Partial-thickness burn','Second-degree burn'],Remodeling:['Remodelling']};
for(const [section,rows] of Object.entries(objectiveChecks))rows.forEach(([p,a,p2,a2,secondObjective],i)=>{
 t(section,i+1,p,a,aliases[a]||[],`The key is ${a}. Use the terms and examples in section ${section} to explain the underlying relationship.`);
 t(section,secondObjective??(i+1),p2,a2,aliases[a2]||[],`The key is ${a2}. Compare this answer with the other examples in section ${section} before trying again.`);
});

x('2.3',2,'Match each event with the form of energy it most directly illustrates.',[
 ['Ions carry current across a neuron membrane','Electrical energy'],
 ['A contracting muscle lifts a load','Mechanical energy'],
 ['Energy from ATP hydrolysis powers cellular work','Chemical energy'],
 ['Light reaches photoreceptors in the retina','Radiant energy']
],'Ion movement transfers charge. A moving load illustrates mechanical work. ATP participates in chemical energy transfer, and light carries electromagnetic energy.');
m('2.3',3,'In muscle, creatine phosphate donates a phosphate to ADP. The products are creatine and ATP. Which reaction pattern describes the whole event?','Exchange',
 ['Synthesis of one product from all reactants','Decomposition of one reactant with no transfer','Dissolving a salt into ions'],
 'One reactant loses a phosphate group and the other gains it. Follow that transferred group to recognize an exchange reaction.');
// Solution concentration is a quantitative extension, separate from §2.4’s stated objectives.
m('2.4',[],'A sample contains 0.15 mol of glucose in a final solution volume of 750 mL. What is its molarity?','0.20 mol/L',
 ['0.00020 mol/L','0.1125 mol/L','5.0 mol/L'],
 'Convert 750 mL to 0.750 L before dividing. Molarity = moles of solute ÷ liters of solution = 0.15 ÷ 0.750 = 0.20 mol/L.');
x('3.2',3,'Match each cytoskeletal component with the process its structure supports.',[
 ['Actin microfilaments','Interact with myosin to contract a cell'],
 ['Keratin intermediate filaments','Resist pulling forces in epithelial cells'],
 ['Tubulin microtubules','Provide tracks for vesicles and form the mitotic spindle']
],'A thin actin filament can slide past myosin. Rope-like intermediate filaments distribute tension. Hollow microtubules guide cargo and organize chromosome movement.');
m('4.6',4,'The same superficial injury closes more slowly in older epidermis. The wound depth and blood supply are comparable. Fewer basal cells enter the cell cycle. Which finding best explains the slower repair?','Reduced production of replacement keratinocytes',
 ['A deeper injury has destroyed the entire dermis','Older epidermis normally changes into cardiac muscle','A larger blood vessel must have been severed'],
 'Basal cells replenish the epidermis by division. Fewer cells entering the cycle can slow renewal with age, even when tissue type, wound depth and perfusion are comparable.');
x('5.1',5,'Match each observation to the mechanism that best explains it.',[
 ['Skin darkens days after repeated ultraviolet exposure','Increased melanin production and transfer to keratinocytes'],
 ['A warm cheek flushes within seconds as blood flow rises','More blood in dilated dermal vessels'],
 ['Measured oxygen saturation falls while blood flow is maintained','A greater proportion of deoxygenated hemoglobin']
],'Melanin forms in epidermal melanocytes. Vessel filling and the oxygenation of the blood within vessels can change visible color on a much shorter time scale. Appearance varies with baseline pigmentation and lighting.');

export const foundationsBank=[...items.map(q=>q.type==='text'?{...q,answerPolicy:{kind:'concept'}}:q),...systemQuestions,...imported,...cellTissue,...skin.bank];
