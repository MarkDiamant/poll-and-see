/* Framed homepage preview only. It cannot navigate, send data or change records. */
(()=>{
 const allowed=new Set(['https://diamantsolutions.co.uk','https://www.diamantsolutions.co.uk']);
 let animation=0,active=false,started=0;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const stop=()=>{cancelAnimationFrame(animation);animation=0;active=false;};
 const reset=()=>window.scrollTo({top:0,left:0,behavior:'instant'});
 const start=()=>{
  stop();reset();if(reduced.matches)return;
  active=true;started=performance.now();
  const step=now=>{
   if(!active)return;
   const max=Math.max(0,document.documentElement.scrollHeight-innerHeight);
   const elapsed=Math.max(0,now-started-1200);
   // Consistent readable movement, capped by the actual page, never blank canvas.
   const y=Math.min(max,1560)*Math.min(1,elapsed/12000);
   window.scrollTo({top:Math.round(y),left:0,behavior:'instant'});
   if(elapsed<12000&&y<max)animation=requestAnimationFrame(step);else animation=0;
  };
  animation=requestAnimationFrame(step);
 };
 addEventListener('message',event=>{
  if(parent===window||event.source!==parent||!allowed.has(event.origin))return;
  const d=event.data;if(!d||d.type!=='diamant-portfolio-preview'||d.version!==1||!['start','stop'].includes(d.action))return;
  if(d.action==='stop')stop();else start();
 });
 reduced.addEventListener('change',()=>{if(active){stop();reset();}});
 addEventListener('pagehide',stop);
})();
