// Original diagrams for sections whose OpenStax text has no numbered figure.
const group=(x,shapes)=>`<g transform="translate(${x} 0)">${shapes}</g>`;
const trace=d=>`<path d="${d}" fill="none" stroke="#19685d" stroke-width="3" stroke-linejoin="round"/>`;
const title=(y,text)=>`<text x="64" y="${y}" text-anchor="middle" font-family="system-ui" font-size="12" fill="#173e42">${text}</text>`;
function joint(stage){
  const gap=[2,6,12][stage],upper=48-gap/2,lower=48+gap/2;
  const ends=`<g fill="#8ccbbc" stroke="#275e57" stroke-width="2"><path d="M46 9h36v16q0 7 7 12q5 7-9 8q-16-5-32 0q-13-1-9-8q7-5 7-12Z" transform="translate(0 ${upper-45})"/><path d="M46 87h36V70q0-6 7-12q5-7-9-8q-16 5-32 0q-13 1-9 8q7 5 7 12Z" transform="translate(0 ${lower-50})"/></g>`;
  const zone=stage===0?'<path stroke="#aa543f" stroke-width="4" d="M43 47Q65 44 85 47"/>':stage===2?'<path d="M43 29Q22 50 43 72M85 29Q106 50 85 72" fill="none" stroke="#ad664b" stroke-width="3"/>':'';
  return ends+zone+title(112,['Interzone','Cavity opens','Capsule surrounds'][stage]);
}
const twitch=['M10 79h10C34 79 40 28 55 28S82 79 119 79','M10 79h12C28 79 29 28 38 28S51 79 85 79h34','M10 79h12C28 79 29 28 38 28S51 79 85 79h34'];
const fiber=['Slow oxidative','Fast oxidative','Fast glycolytic'];
const fiberPlot=(i)=>'<path d="M10 18v61h109" fill="none" stroke="#73908c"/>'+trace(twitch[i])+'<text x="118" y="74" text-anchor="end" font-family="system-ui" font-size="10" fill="#173e42">Time →</text><text x="13" y="16" font-family="system-ui" font-size="10" fill="#173e42">Relative tension</text>'+title(103,fiber[i])+title(122,['High endurance','Moderate endurance','Early fatigue'][i]);
function repair(i){
  const cell=(x,y,color)=>`<ellipse cx="${x}" cy="${y}" rx="15" ry="5" fill="${color}" stroke="#265a57"/>`;
  if(i===0)return '<path stroke="#b27767" stroke-width="11" d="M12 52h40m15 0h44"/>'+cell(61,39,'#76bbac')+trace('M58 29l3 8 5-6')+title(97,'Skeletal')+title(115,'Satellite cells');
  if(i===1)return '<path stroke="#b27767" stroke-width="12" d="M16 37l32 16 26-17m-26 17 33 16 29-15"/><path stroke="#50778b" stroke-width="3" d="M52 38l28 28m-20-31 25 26m-33-18 20 25"/>'+title(97,'Cardiac')+title(115,'Scar formation');
  return cell(27,49,'#88b79b')+trace('M46 49h20l-5-4m5 4-5 4')+cell(92,40,'#88b79b')+cell(92,59,'#88b79b')+title(97,'Smooth')+title(115,'Cell division');
}
const figures={
  '9.7':{name:'How a synovial joint forms',panel:joint,alt:'Three stages show cartilage ends separated first by an interzone and later by a cavity enclosed by a capsule.',caption:'The joint interzone develops between adjacent cartilage models. A cavity opens in its center. Surrounding tissue forms the capsule and ligaments, and articular cartilage remains on the facing bone surfaces.'},
  '10.5':{name:'Compare three skeletal muscle fibers',panel:fiberPlot,alt:'Normalized twitch tension against time, plotted at the same scale. Slow oxidative tension rises and falls more slowly. Both fast fibers peak earlier. Endurance is highest for slow oxidative and lowest for fast glycolytic fibers.',caption:'Read each curve left to right as one twitch. Height is normalized to compare speed. Slow oxidative fibers rely mainly on aerobic ATP production. Fast oxidative fibers can also use glycolysis. Fast glycolytic fibers rely heavily on glycolysis and fatigue sooner with repeated stimulation.'},
  '10.9':{name:'How muscle tissue repairs injury',panel:repair,alt:'Three schematics show a satellite cell near a skeletal fiber, scar tissue between cardiac fibers, and dividing smooth muscle cells.',caption:'Satellite cells can fuse with damaged skeletal fibers. Adult cardiac muscle has very limited replacement capacity, so substantial injury often heals with a fibrous scar. Smooth muscle cells can divide and replace damaged tissue.'}
};
export function lessonComparisonFigure(id){
  const figure=figures[id];
  if(!figure)return '';
  const panels=[0,1,2].map(i=>group(i*136,figure.panel(i))).join('');
  return `<figure class="lesson-comparison"><h3>${figure.name}</h3><svg viewBox="0 0 408 135" role="img" aria-label="${figure.alt}" style="display:block;width:100%;max-height:22vh;background:#f4f4e9;border-radius:8px">${panels}</svg><figcaption>${figure.caption}</figcaption><small>Original Osteon diagram · OpenStax §${id}</small></figure>`;
}
