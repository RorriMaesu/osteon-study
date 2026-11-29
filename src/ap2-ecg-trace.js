// Original idealized lead II traces. All displayed times are onsets in seconds.
const x=t=>22+96*t,baseline=82;
const shapes={
  p:[[0,0],[.02,5],[.04,8],[.06,5],[.08,0]],
  qrs:[[0,0],[.01,-5],[.03,35],[.055,-11],[.08,0]],
  t:[[0,0],[.04,4],[.08,9],[.12,4],[.16,0]]
};
function wave(t,samples){
  if(t<0||t>samples.at(-1)[0])return 0;
  for(let i=1;i<samples.length;i++){
    const [b,v]=samples[i],[a,u]=samples[i-1];
    if(t<=b)return u+(v-u)*(t-a)/(b-a);
  }
  return 0;
}
export const secondsFromStripX=px=>Math.max(0,Math.min(6,Math.round((px-22)/96*50)/50));
export const onsetList=list=>list.map(t=>t.toFixed(2)).join(', ');
export function renderECGTrace({p,qrs},markers=[],label='Six-second teaching ECG'){
  const voltage=t=>p.reduce((s,at)=>s+wave(t-at,shapes.p),0)+qrs.reduce((s,at)=>s+wave(t-at,shapes.qrs)+wave(t-at-.20,shapes.t),0);
  let path='';
  for(let i=0;i<=1200;i++){const t=i/200;path+=(i?' L':'M')+x(t).toFixed(1)+' '+(baseline-voltage(t)).toFixed(1);}
  const grid=Array.from({length:151},(_,i)=>`<path d="M${x(i/25)} 32v70" stroke="${i%5?'#eee4dc':i%25?'#d5c1b4':'#a48776'}"/>`).join('');
  const ticks=Array.from({length:7},(_,i)=>`<text x="${x(i)}" y="124">${i} s</text>`).join('');
  const pins=markers.map(({time,name,y=23})=>`<path d="M${x(time)} ${y+3} V${baseline-voltage(time)-4}" stroke="#943b19" stroke-dasharray="3 2"/><text x="${x(time)}" y="${y}" fill="#75331c">${name}</text>`).join('');
  return `<svg class="curr-plot" viewBox="0 0 620 136" role="img" aria-label="${label}"><g fill="#214840" text-anchor="middle" font-size="14" font-family="system-ui">${grid}${ticks}<path d="${path}" stroke="#164d49" stroke-width="2.3" fill="none"/>${pins}</g></svg>`;
}
