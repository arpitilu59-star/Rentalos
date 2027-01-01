/* RentalOS • How it works. Classic external script. No timer, autoadvance,
   global input hooks, routing calls or UI changes outside the supplied root. */
(() => {
  'use strict';
  if (window.RentalOSJourney) return;
  const source = document.currentScript;
  const origin = new URL('.', source.src);
  const stages = ['discover', 'connect', 'book', 'live', 'pay', 'maintain', 'manage', 'move'];
  const angles = [48, 102, 15, 87, 27, 105, 9, 48]; // frame numbers at 1/3 degree increments
  const instances = new WeakMap();
  let nextId = 0;
  const clamp = n => Math.max(0, Math.min(n, 1));
  const ease = n => .5 - .5 * Math.cos(Math.PI * clamp(n));
  const phase = (n, a, b) => ease((n - a) / (b - a));
  const mix = (a, b, v) => a + (b - a) * v;
  const stops = [2.54, 2.45, 2.58, 2.66, 3.04, 3.1, 2.66, 2.35];

  // Shared by the track and the scene. Paths, palette and easing come from the film.
  function artwork(c) {


    const PI=Math.PI,tau=2*PI,{sin,cos}=Math, clamp=x=>Math.min(1,Math.max(0,x)),ease=x=>.5-.5*cos(PI*clamp(x)),phase=(t,a,b)=>ease((t-a)/(b-a)),mix=(a,b,u)=>a+u*(b-a);
    const pop=(t,a,b)=>{let j=phase(t,a,b);return j+.12*sin(PI*j)*j+.08*sin(PI*j)*j*j};
    const navy='#06498d',ink='#241622',muted='#443e44',azure='#2077be',ice='#ecf7ff',gold='#e9a028',green='#139270';
    function place(x,y,f,s=1,angle=0){c.save();c.translate(x,y);c.rotate(angle);c.scale(s,s);f();c.restore()}
    function opacity(a,f){if(a<=0)return;c.save();c.globalAlpha*=clamp(a);f();c.restore()}
    function shade(f,b=14,y=6,col='#14477530',x=0){c.save();c.shadowColor=col;c.shadowBlur=b;c.shadowOffsetY=y;c.shadowOffsetX=x;f();c.restore()}
    function grad(x,y,X,Y,...st){const g=c.createLinearGradient(x,y,X,Y);st.forEach((it,i)=>Array.isArray(it)?g.addColorStop(...it):g.addColorStop(i/(st.length-1),it));return g}
    function paint(fill,line,n=1){if(fill){c.fillStyle=fill;c.fill()}if(line){c.lineWidth=n;c.strokeStyle=line;c.stroke()}}
    function rr(x,y,w,h,r,f,l,n){c.beginPath();c.roundRect(x,y,w,h,r);paint(f,l,n)}
    function dot(x,y,r,f,l,n){if(r<=0)return;c.beginPath();c.arc(x,y,r,0,tau);paint(f,l,n)}
    function oval(x,y,a,b,f,l,n){c.beginPath();c.ellipse(x,y,a,b,0,0,tau);paint(f,l,n)}
    function seg(x,y,X,Y,col,n){c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);paint(null,col,n)}
    function dpath(str,fill,line,n=1){let p=new Path2D(str);if(fill){c.fillStyle=fill;c.fill(p)}if(line){c.strokeStyle=line;c.lineWidth=n;c.stroke(p)}}
    function txt(x,y,a,sz,font,col,align='left',mx=3000,spacing=0){
     c.save();c.textBaseline='middle';c.textAlign=align;c.font=(font==='Body'?'400 ':'700 ')+sz+'px '+(font==='Symbolic'?'Arial, sans-serif':'ROSJourneySans, Arial, sans-serif');c.fillStyle=col;c.letterSpacing=spacing+'px';c.fillText(a,x,y,mx);c.restore()
    }
    function tick(x,y,size,col='#fff',a=1){
     if(a<=0)return;
     place(x,y,()=>{c.beginPath();c.moveTo(-10,0);if(a<=.35)c.lineTo(-10+a/.35*7,a/.35*7);else {c.lineTo(-3,7);let k=(a-.35)/.65;c.lineTo(-3+14*k,7-15*k)}paint(null,col,3.5)},size/22)
    }
    function sparkle(x,y,size,color){
     if(size<=0)return;
     place(x,y,()=>{dpath('M0 -12 Q1 -1 10 0 Q1 1 0 12 Q-1 1 -10 0 Q-1 -1 0 -12Z',color)},size/12)
    }
    function sparkBurst(x,y,t,rad=94) {
     if(t<0||t>1)return;
     for(let j=0;j<8;j++){
       const r=(rad+.19*rad*cos(j*4))*(.45+.55*ease(t)),ang=j*PI/4-.28;
       sparkle(x+cos(ang)*r,y+sin(ang)*r,(5+(j%3)*4)*sin(PI*t),j%2?'#f5ae35':'#58a8ed')
     }
    }
    function glyph(i,col){
     const icons=[
     'M11.3 11.3L21 21',
     'M-5 4C-9 5 -13 6 -19 10L-17 2C-25 -7 -19 -19 -6 -19C3 -19 9 -15 10 -10 M4 -7C-12 -3 -9 16 7 16Q11 16 14 15L21 19L19 11C27 1 17 -9 4 -7Z',
     'M-19 -6H19 M-10 -21V-13M10 -21V-13M-8 6L-2 11L9 0',
     'M-19 -3L-19 16Q-19 19 -15 19H-6V5H6V19H15Q19 19 19 16V-3 M-22 -1L0 -21L22 -1',
     'M18 -10V-15Q18 -19 14 -19H-14Q-21 -19 -21 -12V11Q-21 18 -14 18H15Q19 18 19 14V9 M-21 -12Q-21 -9 -14 -9H16Q20 -9 20 -6V-1 M22 -1H9C2 -1 2 9 9 9H22Z',
     'M0 -5C-3 -16 7 -23 15 -20L8 -13L10 -8L15 -7L21 -14C24 -3 16 5 6 3L-12 20C-18 25 -24 18 -19 12Z',
     'M-19 -13H-13M-3 -13H19M-19 0H4M14 0H19M-19 13H-9M1 13H19',
     'M-18 -1V14L0 22L18 14V0 M0 22V6 M-17 -12L0 -5L18 -12L1 -20Z M0 -5L-6 4L-24 -3L-17 -12M0 -5L6 4L24 -3L18 -12'
     ];
     if(i==0)dot(-3,-3,17.25,null,col,3.6);
     if(i==2)rr(-19,-16,38,36,5,null,col,3.2);
     if(i==4)dot(10,4,1.74,col);
     if(i==6)for(let [x,y]of[[-8,-13],[9,0],[-4,13]])dot(x,y,4.9,null,col,3.2);
     dpath(icons[i],null,col,i==0?3.8:3.14)
    }
    function key(t,position,arc){
     const x=0, y=-3*arc;
     place(x,y,()=>{
      const shape=new Path2D('M-12 -9 L44 -9 L57 1 L46 11 L37 11 L37 19 L27 19 L27 10 L18 10 L18 15 L8 15 L8 10 L-12 10 A25 25 0 1 1 -12 -9 Z M-24 0 A11 11 0 1 0 -46 0 A11 11 0 1 0 -24 0Z');
      function shell(fill,stroke,w){
       c.fillStyle=fill;c.fill(shape,'evenodd');c.strokeStyle=stroke;c.lineWidth=w;c.stroke(shape);
      }
      shade(()=>place(0,2,()=>shell('#b47216','#a37427',2)),9,5,'#67401153',1);
      place(0,-1.6,()=>shell(grad(-5,-28,6,28,'#fff2ac','#f9bd45','#ffe7a0','#e99c23','#f0b84e'),'#b77a24',1.58));
      seg(-10,-5,41,-5,'#fffbcd',2.5);seg(-9,.25,47,.25,'#ca8523',1.75);
      dot(-35,-1.6,13.2,null,'#ffeb9a',2);
      sparkle(-49,-18,5+4*Math.pow(Math.max(0,sin(t*3.18)),5),'#fffde0');
      sparkle(-46,-23,5+6*Math.pow(Math.max(0,sin(t*3.18)),5),'#ffbc32')
     },1+.055*arc,-.095+sin(position*2*PI)*.186);
    }
    const blues=()=>grad(-60,-42,63,62,'#3485d8','#075aa9','#063274');
    const amber=()=>grad(-38,-58,49,43,'#fff1a5','#ffc04c','#dc8318');
    function dashLink(t,sw){
     c.save();c.setLineDash([6,12]);c.lineDashOffset=-t*15;
     c.beginPath();c.moveTo(1005,710);
     c.bezierCurveTo(1086,706,1102,725,1165,728);
     c.bezierCurveTo(1296,737,1307,598,1411,665);
     c.bezierCurveTo(1445,687,1509,743,1580,705);
     paint(null,grad(1005,0,1512,0,'#9acaf000','#3785cd94','#2069b0'),2.65);
     c.restore();
    }
    function discover(t){
     let scale=pop(t,.78,1.25);
     if(scale<.01)return;
     for(let i=0;i<2;i++){
      let k=(t-.85+i*.81)%1.62/1.62;
      if(k>0)opacity((1-k)*scale,()=>oval(0,70,20+k*76,8+k*24,'#4297ec23','#2c83da',2.5))
     }
     oval(0,70,19*scale,7*scale,navy);
     place(0,65-8*scale-6*sin((t-.85)*3),()=>{
       shade(()=>dpath('M0 0C-14 -19 -65 -72 -65 -112A65 65 0 0 1 65 -112 C65 -72 14 -19 0 0Z',grad(-20,-177,43,0,'#45a0ed','#1160b7','#043672'),'#fff',6),14,8,'#1237723c');
       dot(0,-112,31,'#f6fcff','#074382',3);
       place(0,-112,()=>glyph(3,navy),.87);
       c.beginPath();c.arc(0,-112,55,PI*1.12,PI*1.45);paint(null,'#d8eeff97',4.3)
     },scale);
    }
    function bubble(text,x,y,left,alpha,typing,t){
     const w=253,h=67;
     if(alpha<.02)return;
     place(x,y,()=>{
       shade(()=>{
         let col=left?'#fff':navy;
         rr(-w/2,-h/2,w,h,22,col,left?'#b4d7f4':null,2.1);
         if(left)dpath('M-101 30L-109 48L-74 30Z',col);else dpath('M103 29L109 48L75 29Z',col);
       },14,9,'#0e396727');
       opacity(1-typing,()=>txt(0,-1,text,23.2,'Bold',left?ink:'#fff','center',222));
       opacity(typing,()=>{for(let i=-1;i<=1;i++)dot(i*18,-3*sin(t*11-i*1.3),5,'#fff')})
     },alpha)
    }
    function connect(t) {
     bubble('Can I visit today?',-32,-55,true,pop(t,.25,.7),0,t);
     bubble('Yes, 5 pm works.',28,43,false,pop(t,.99,1.41),1-phase(t,1.78,2.03),t);
    }
    function badge(x,y,u,col=green,type=0) {
     if(u<=.005)return;
     place(x,y,()=>{
      shade(()=>dot(0,0,35,col,'#fff',5),10,3);
      if(type===0)tick(0,0,32,'#fff',phase(u,.23,.81));
      if(type===1){dot(0,0,17,null,'#fff',3.8);seg(0,-10,0,1,'#fff',3.3);seg(0,1,9,7,'#fff',3.3)}
      if(type===2){dpath('M-15 1L17 -14L5 16L-2 4L-15 1ZM-2 4L16 -13',null,'#fff',3.3)}
     },u+.125*sin(PI*u))
    }
    function book(t) {
     const a=pop(t,.1,.52),v=phase(t,.82,1.36),stamp=phase(t,1.57,1.95);
     place(0,0,()=>{
      shade(()=>rr(-94,-84,188,168,22,'#e2ecfc','#a4caeb',2),21,11);
      rr(-94,-90,188,164,22,'#fff','#b7d5ed',2);
      rr(-94,-90,188,48,[22,22,0,0],blues());
      for(let x of [-57,57]){dot(x,-69,9,'#012b5a');rr(x-5,-103,10,38,5,amber())}
      for(let j=0;j<3;j++)for(let i=0;i<5;i++){
        const k=j*5+i,cl=clamp(8*v-k);
        if(k===7)dot(-66+i*33,-16+j*33,6+13*cl,cl>.01?navy:'#9dbcd5');
        else rr(-72+i*33,-22+j*33,12,12,3.6,k<8?'#85a8cc':'#ccdbea')
      }
      opacity(v,()=>dot(0,17,6,'#e8f5ff'));
      badge(81,60,stamp,'#df8e1f',1)
     },a,-.08*(1-v));
     sparkBurst(74,56,(t-1.83)/.65,55)
    }
    function live(t,u){
     let a=pop(t,.22,.62);
     place(0,-17,()=>{

      shade(()=>rr(-107,-52,214,104,52,'#fff','#ccdff3',2),16,7);
      rr(-100,-45,200,90,45,grad(-104,-33,110,45,'#87cafd','#2357a1','#122c5e'));
      for(let j=0;j<6;j++)sparkle(4+j*14,-20+34*sin(j*24.45),2+j%3,'#dbf5ff');
      place(-54,0,()=>{for(let i=0;i<8;i++){c.rotate(PI/4);seg(0,18,0,25,'#fff1b2',3.3)}dot(0,0,13,'#ffe489')});
      place(55,0,()=>dpath('M0 -22C-25 -20 -30 14 -8 21Q14 29 23 7Q-7 15 0 -22Z','#fff9d1'));
      place(mix(-54,54,u),0,()=>{
       shade(()=>dot(0,0,38,'#fff'),9,3,'#153f736a');
       opacity(1-u,()=>{for(let i=0;i<8;i++){c.rotate(PI/4);seg(0,19,0,26,'#dc861e',3.55)}dot(0,0,14,'#ffc442')});
       opacity(u,()=>{dpath('M0 -23C-26 -19 -29 16 -7 22Q15 28 23 5Q-5 16 0 -23Z','#173c83');sparkle(12,-11,8,'#458ae5')})
      })
     },a)
     for(let j=0;j<6;j++)sparkle((j-3)*36,(-1)**j*(87-j*2),u*(5+3*sin(t*3+j)),j%2?'#5793c7':'#e6af33')
    }
    function pay(t){
     const a=pop(t,.15,.61),v=phase(t,.64,1.47),slip=phase(t,1.68,2.45);
     place(0,0,()=>{
      shade(()=>rr(-99,-41,197,137,21,'#03295e'),17,10);
      place(-5,-37,()=>rr(-87,-25,174,60,12,'#6fbbcd','#276a94',2),1,-.116);
      place(3,-22,()=>rr(-87,-25,173,60,13,'#e3b365','#e99a32',2),1,-.151);
      let top=mix(-116,15,v);
      opacity(phase(t,.27,.64)*(1-slip),()=>place(-7,top,()=>{
        c.scale(.56+.44*Math.abs(cos(PI*2*v)),1);
        dot(0,0,43,amber(),'#cf7a11',3.5);
        dot(0,0,34,null,'#ffffc2',3);
        txt(0,2,'₹',45,'Symbolic','#965412','center')
      },1,.12*sin(t*3)));
      if(slip>0)place(-12,39-slip*134,()=>{
        rr(-57,-8,114,127,6,'#fff','#b2cde9',2.5);
        txt(0,18,'₹',28,'Symbolic',navy,'center');
        for(let i=0;i<3;i++)seg(-36,39+i*16,i===2?6:34,39+i*16,'#a9c5df',4);
      },1,-.075*slip);
      rr(-99,-15,198,114,21,blues(),'#013875',2.6);
      c.save();c.setLineDash([4,6]);rr(-91,-6,181,97,14,null,'#b9d9ff8c',1.6);c.restore();
      rr(30,14,80,54,15,grad(32,15,74,68,'#81bdf0','#3978c9'),'#f1fbff',3);
      dot(53,41,9,'#ffda77','#e7ae4b',2);
      badge(63,-58,phase(t,2.41,2.84),azure,2)
     },a)
    }
    function maintain(t){
     const a=pop(t,.16,.61),turn=phase(t,.66,1.38)-phase(t,1.44,1.72)+phase(t,1.83,2.44);
     place(0,0,()=>{
       shade(()=>rr(-80,-86,161,174,27,'#fff','#b3d5f1',2),18,10);
       rr(-69,-74,138,149,21,grad(-45,-33,69,76,'#e1f4ff','#a7cbee'));
       for(let x of [-54,54])for(let y of [-60,60]){dot(x,y,5,'#689ac6');seg(x-2,y+2,x+2,y-2,'#fff',1.2)}
       place(13,-17,()=>{
        for(let k=0;k<6;k++){c.rotate(PI/3);rr(-22,-33,44,66,4,'#3567a1')}
        dot(0,0,16,'#e3f2ff');dot(0,0,10,'#4b6994')
       },1,turn*1.18);
       place(13,-17,()=>{
        const w='M-12 13 L-93 96 Q-109 113 -93 126 Q-80 136 -67 119 L10 34 C45 45 72 13 57 -19 L30 9 L9 3L4 -18L32 -47C0 -58 -28 -26 -12 13Z';
        shade(()=>dpath(w,grad(-43,-45,23,44,'#ecf8ff','#88b8dd','#ffffff','#75a5d2'),'#416891',3.25),9,6,'#16396445');
        seg(-76,104,-36,59,navy,24);
        seg(-76,104,-36,59,'#1878bf',13);
        dot(-82,111,5,'#fff')
       },.95,-.34+turn*.95);
     },a);
     sparkBurst(45,-35,(t-2.27)/.77,64)
    }
    function manage(t){
     const a=pop(t,.04,.49);
     place(0,0,()=>{
      shade(()=>dpath('M-108 -50Q-108 -68 -91 -68L-28 -68L-9 -49H93Q108 -49 108 -33V77Q108 94 91 94H-91Q-108 94 -108 75Z','#083d83'),16,9);
      for(let i=0;i<3;i++){
        const v=phase(t,.38+i*.325,1.08+i*.33);
        place((i-1)*43*v,39-73*v-10*(i%2),()=>{
          rr(-50,-79,100,157,9,['#e7f4ff','#fff7dc','#fff'][i],'#8fb8db',2.3);
          rr(-35,-57,43,9,4,[navy,'#d48a2c',green][i]);
          for(let j=0;j<4;j++)seg(-34,-29+j*17,28-(j%2)*22,-29+j*17,'#94aec8',4)
        },1,(i-1)*.226*v);
      }
      rr(-110,-7,220,108,16,blues(),'#114d92',2);
      place(0,45,()=>glyph(6,'#fff'),1.02);
      badge(95,65,phase(t,2,2.38),green)
     },a)
    }
    function move(t) {
     const slide=phase(t,.2,1.27),a=pop(t,0,.47);
     place(-105*(1-slide),13,()=>{
       const ext=phase(t,1.3,1.84);
       for(let x of [-48,48])dot(x,87,11,'#27415f');
       for(let x of [-25,25])rr(x-4,-71-55*ext,8,73,4,'#67889e');
       rr(-32,-82-54*ext,64,18,8,ink);
       shade(()=>rr(-75,-72,150,158,27,blues(),'#123f74',3),15,7);
       for(let i=0;i<5;i++){
         rr(-55+25*i,-48,10,106,5,'#05437e');
         rr(-53+25*i,-48,4.3,106,3,'#3b84ca')
       }
       place(53,-40,()=>{
         seg(0,-12,-13,-46,'#a9772e',3);
         rr(-21,-18,42,57,8,amber(),'#c78322',2);
         dot(0,-8,4,'#aa731b');
         place(0,14,()=>glyph(3,'#92500b'),.48)
       },1,.3+.36*sin(t*6)*(1-slide))
     },a,.182*(1-slide))
    }

    const labels=[discover,connect,book,live,pay,maintain,manage,move];
    function nt(t){return phase(t,1.03,1.81)}
    function art(i,t,weight){
     if(weight<=0)return;
     let x=[1360,1295,1307,1310,1307,1298,1308,1326][i],y=[628,606,610,612,614,606,604,610][i];
     opacity(weight,()=>{
       place(x+8*(1-weight),y+12*(1-weight)+2.1*sin(t*2.18),()=>{
        labels[i](t,nt(t));
       },.88+.12*weight);
     })
    }

    function route(width, height, positions, pos, visited, travel, clock) {
      // Use the real centres of the buttons. Resizing does not change the active index.
      const base = Math.min(positions.length - 2, Math.floor(pos));
      const part = pos - base;
      const px = mix(positions[base], positions[base+1], part);
      const unit = Math.min(height/96, (positions[1]-positions[0])/230);
      const bend = 19 * unit;
      const centerY = height/2;
      const edge = (start, stop) => {
        const span = stop - start;
        c.bezierCurveTo(start + span*.245,centerY-bend,stop-span*.245,centerY+bend,stop,centerY);
      };
      function line() {
        c.beginPath();
        c.moveTo(positions[0],centerY);
        for (let i=1; i<positions.length; i++) edge(positions[i-1],positions[i]);
      }
      c.save();
      c.setLineDash([6*unit,11*unit]);
      line();
      paint(null,'#9abede',Math.max(1.3,3*unit));
      c.beginPath();
      c.rect(0,0,px,height);
      c.clip();
      line();
      paint(null,'#176db5',Math.max(1.55,3.4*unit));
      c.restore();
      positions.forEach((x,i) => {
        if (Math.abs(pos-i) < .31) return;
        const done=visited.has(i);
        const size=Math.max(.60,unit);
        dot(x,centerY,(done?11:7)*size,'#fff','#fff',3*size);
        dot(x,centerY,(done?11:6)*size,done?'#156cb6':'#f7fcff',done?navy:'#7caad3',2*size);
        if (done) tick(x,centerY,12.5*size);
      });
      // No idle bob, rotation or sparkle. Only a committed activation changes pos.
      const shift = 3*part*(1-part)*(2*part-1)*bend;
      const arc = Math.sin(Math.PI*travel);
      place(px,centerY+shift,()=>key(clock,pos,arc),unit);
    }
    return {route, art, dashLink};
  }

  // The three orbit sheets hold 97 camera views. No WebGL setup or video playback.
  const sheets = [
    {name:'orbit-a', first:9, last:41},
    {name:'orbit-b', first:42, last:73},
    {name:'orbit-c', first:74, last:105}
  ];
  function library(base, onReady) {
    const entries = new Map();
    let closed = false;
    function request(name) {
      if (entries.has(name) || closed) return;
      const image = new Image();
      const entry = {image, ready:false};
      entries.set(name,entry);
      image.decoding = 'async';
      image.onload = () => {
        if (closed || entries.get(name)!==entry) return;
        entry.ready = true;
        onReady();
      };
      image.onerror = () => {
        if (entries.get(name)===entry) entries.delete(name);
      };
      image.src = new URL('frames/'+name+'.webp',base).href;
    }
    function get(name) {
      const entry=entries.get(name);
      return entry?.ready ? entry.image : null;
    }
    function prepare(i, from, reduced) {
      // The destination still has priority. Degraded connections never block the CTA.
      request(stages[i]);
      if (i===3) request('night');
      if (reduced) return;
      if (i===7) request('discover');
      if (i===0) request('assemble');
      if (i===7) request('packing');
      const lo=Math.min(angles[i],from), hi=Math.max(angles[i],from);
      if (hi-lo<.1) return;
      const order=from<angles[i] ? sheets : [...sheets].reverse();
      for (const s of order) if (s.last>=lo && s.first<=hi) request(s.name);
    }
    function trim() {
      // A loaded sheet is 18–22 MB decoded. Drop references when the gesture ends.
      for (const name of ['assemble','packing',...sheets.map(s=>s.name)]) {
        const entry=entries.get(name);
        if (entry) entry.image.onload=entry.image.onerror=null;
        entries.delete(name);
      }
    }
    function close() {
      closed=true;
      for (const entry of entries.values()) entry.image.onload=entry.image.onerror=null;
      entries.clear();
    }
    return {request,get,prepare,trim,close};
  }

  function renderer(canvas) {
    const c=canvas.getContext('2d');
    const art=artwork(c);
    const view={c,art,width:0,height:0,scale:1};
    view.measure=()=>{
      const r=canvas.getBoundingClientRect();
      view.width=r.width;
      view.height=r.height;
      if (!r.width || !r.height) return;
      view.scale=Math.min(2.25,window.devicePixelRatio||1,2700/r.width);
      const w=Math.round(r.width*view.scale),h=Math.round(r.height*view.scale);
      if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
    };
    view.clear=()=>{
      c.setTransform(1,0,0,1,0,0);
      c.clearRect(0,0,canvas.width,canvas.height);
      c.lineJoin=c.lineCap='round';
      c.imageSmoothingQuality='high';
    };
    return view;
  }

  function scenePainter(view, images, poster) {
    const {c,art}=view;
    const stageFrame=i=>images.get(stages[i]) || images.get('discover');
    function pose(i) {
      return i===3 ? images.get('night') || stageFrame(i) : stageFrame(i);
    }
    return function paintScene(i, state) {
      if (!view.width || !view.height) return;
      const {yaw, progress, time, from, moving}=state;
      const left=1043, top=369;
      const width=1030, height=472;
      const s=Math.min(view.c.canvas.width/width,view.c.canvas.height/height);
      view.clear();
      c.setTransform(s,0,0,s,(c.canvas.width-width*s)/2-left*s,(c.canvas.height-height*s)/2-top*s);
      const t=Math.max(0,time);
      const glow=i===3 ? phase(t,1.03,1.81) : 0;
      const sweep=Math.sin(Math.PI*progress);
      const size=537+20*Math.max(1-phase(progress,0,.52),phase(t,0,1.65))-8*sweep;
      const x=1760+13*Math.cos(yaw/53), y=603;
      const dest=[x-size/2,y-size*7/18,size,size*7/9];
      let painted=false;
      function still(img,alpha=1) {
        if (!img || alpha<=0) return;
        c.globalAlpha=alpha;
        c.drawImage(img,...dest);
        c.globalAlpha=1;
        painted=true;
      }
      function cell(name,frame,alpha=1) {
        const img=images.get(name);
        if (!img || alpha<=0) return false;
        c.globalAlpha=alpha;
        c.drawImage(img,(frame%6)*432,Math.floor(frame/6)*336,432,336,...dest);
        c.globalAlpha=1;
        painted=true;
        return true;
      }
      function orbit(f,alpha) {
        const sheet=sheets.find(o=>o.first<=f && f<=o.last);
        return sheet && cell(sheet.name,f-sheet.first,alpha);
      }
      art.dashLink(moving?state.clock/2:0,0);
      if (i===0 && progress>.76 && progress<1 && images.get('assemble')) {
        const collapse=phase(progress,.76,1);
        cell('assemble',Math.round(30*(1-collapse)));
      } else if (progress<1) {
        const low=Math.floor(yaw);
        if (orbit(low,1)) {
          if (yaw>low) orbit(low+1,yaw-low);
          if (progress<.16) still(pose(from),1-phase(progress,0,.16));
        } else {
          // Keep a readable still while an atlas or the destination is decoding.
          still(pose(from));
          if (i!==0) still(i===7?images.get('discover'):stageFrame(i),phase(progress,.42,.98));
        }
      } else if (i===0 && time<31/30) {
        cell('assemble',Math.min(30,Math.floor(t*30)));
      } else if (i===7 && t<1.88) {
        if (t>=.58) cell('packing',Math.min(38,Math.floor((t-.58)*30)));
        if (!painted) still(images.get('discover'));
      }
      if (!painted) still(stageFrame(i));
      if (i===3 && glow>0) {
        still(images.get('night'),glow);
        if (images.get('night')) {
          const cx=x+.079*size, cy=y-.113*size;
          const g=c.createRadialGradient(cx,cy,1,cx,cy,61);
          g.addColorStop(0,'#fff2a9aa');g.addColorStop(1,'#ffb94100');
          c.globalAlpha=glow*.65;c.fillStyle=g;c.fillRect(cx-62,cy-62,124,124);c.globalAlpha=1;
        }
      }
      if (progress<.42) art.art(from,stops[from],1-phase(progress,0,.42));
      art.art(i,t,phase(progress,.48,.93));
      if (poster.hidden !== painted) poster.hidden=painted;
    };
  }


  function mount(root) {
    if (!root || !root.matches('[data-ros-journey]')) return null;
    if (instances.has(root)) return instances.get(root);
    const tabs=Array.from(root.querySelectorAll('.rj-tab'));
    const panels=Array.from(root.querySelectorAll('.rj-panel'));
    const list=root.querySelector('.rj-tabs'), route=root.querySelector('.rj-route');
    const scene=root.querySelector('.rj-scene'), poster=root.querySelector('.rj-poster');
    const scroll=root.querySelector('.rj-scroll');
    if (tabs.length!==8 || panels.length!==8 || !list || !route || !scene || !poster || !scroll) return null;
    if (!window.Path2D || !window.ResizeObserver || !window.AbortController ||
        !route.getContext('2d')?.roundRect || !scene.getContext('2d')) return null;
    const base=root.dataset.assetBase ? new URL(root.dataset.assetBase,document.baseURI) : origin;
    const uid='ros-journey-'+(++nextId)+'-';
    const listeners=new AbortController();
    const options={signal:listeners.signal};
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced=()=>motion.matches || root.getAttribute('data-motion')==='off';
    const track=renderer(route), visual=renderer(scene);
    const media=library(base,()=>{if (!destroyed && !animation) paintScene(active,state);});
    const paintScene=scenePainter(visual,media,poster);
    const visited=new Set();
    let active=0, frameId=0, animation=null, destroyed=false, positions=[];
    let state=rest(0);

    function rest(i) {
      return {pos:i,yaw:angles[i],time:stops[i],progress:1,clock:0,from:i,moving:false};
    }
    // Once parked, leave the key's pixels untouched while the room animates.
    let parkedAt = null;
    function paintTrack() {
      if (!track.width || !track.height || positions.length!==8) return;
      if (parkedAt === state.pos && state.progress === 1) return;
      parkedAt = state.progress === 1 ? state.pos : null;
      track.clear();
      track.c.setTransform(route.width/track.width,0,0,route.height/track.height,0,0);
      const p=state.progress;
      track.art.route(track.width,track.height,positions,state.pos,visited,p,p>=1?0:state.clock);
    }
    function draw() {
      paintTrack();
      paintScene(animation?.next ?? active,state);
    }
    function measure() {
      parkedAt = null;
      track.measure();
      visual.measure();
      const left=route.getBoundingClientRect().left;
      positions=tabs.map(btn=>{
        const b=btn.getBoundingClientRect();
        return b.left+b.width/2-left;
      });
      draw();
    }
    function rove(k) {
      tabs.forEach((btn,j)=>{btn.tabIndex=k===j?0:-1;});
    }
    function show(i) {
      tabs.forEach((btn,j)=>{
        btn.setAttribute('aria-selected',String(j===i));
        panels[j].hidden=j!==i;
      });
      rove(i);
    }
    // The next stop is always adjacent. Each leg owns its own clock.
    function markTarget(i) {
      tabs.forEach((tab,j)=>tab.toggleAttribute('data-destination',j===i && j!==active));
    }

    function finish() {
      cancelAnimationFrame(frameId);
      frameId=0;
      animation=null;
      state=rest(active);
      visited.add(active);
      markTarget(-1);
      show(active);
      root.removeAttribute('data-moving');root.removeAttribute('data-arrived');
      draw();
      media.trim();
    }

    function revealPosition(position) {
      // Follow the key within the tab rail only. Never scroll the document.
      if (scroll.scrollWidth<=scroll.clientWidth || !positions.length) return;
      const n=Math.min(6,Math.floor(position));
      const x=mix(positions[n],positions[n+1],position-n);
      const pad=Math.min(75,scroll.clientWidth*.31);
      if (x<scroll.scrollLeft+pad) scroll.scrollLeft=Math.max(0,x-pad);
      if (x>scroll.scrollLeft+scroll.clientWidth-pad) scroll.scrollLeft=x-scroll.clientWidth+pad;
    }

    function beginLeg(goal, now) {
      const p=state.pos;
      const next=goal>p ? Math.floor(p)+1 : Math.ceil(p)-1;
      const distance=Math.abs(next-p);
      const duration=(goal===next ? 1.02 : .78)*Math.max(.20,distance);
      animation={goal,next,from:active,start:now,pos:p,yaw:state.yaw,duration,landed:false};
      markTarget(goal);
      media.prepare(next,state.yaw,reduced());
    }

    function arrive(leg,now) {
      leg.landed=true;
      leg.start=now;
      const previous=active;
      active=leg.next;
      visited.add(active);
      root.setAttribute('data-arrived','');
      show(active);
      markTarget(leg.goal);
      revealPosition(active);
      // Each panel is committed once, in the same order as the physical stops.
      if (active!==previous) {
        root.dispatchEvent(new CustomEvent('rentalos-journey-change',{
          bubbles:true, detail:{step:stages[active],index:active,previous:stages[previous],
            destination:stages[leg.goal],final:active===leg.goal}
        }));
      }
    }

    function run() {
      if (!animation || destroyed) return;
      const leg=animation;
      const now=performance.now();
      const elapsed=Math.max(0,(now-leg.start)/1000);
      const quiet=reduced();
      const final=leg.next===leg.goal;
      // The compact previews still show the distinctive action of every step.
      const hold=quiet ? .42 : .97;
      const intro=leg.next===0 ? 0 : (final ? .31 : .42);
      if (!leg.landed) {
        const progress=quiet?1:ease(elapsed/leg.duration);
        state={
          pos:mix(leg.pos,leg.next,progress),
          yaw:mix(leg.yaw,angles[leg.next],progress),
          progress,clock:elapsed,from:leg.from,moving:true,
          time:progress*intro
        };
        if (progress>=1) {
          state.pos=leg.next;
          state.yaw=angles[leg.next];
          if (quiet) state=rest(leg.next);
          arrive(leg,now);
          if (animation!==leg || destroyed) return;
          if (quiet && final) return finish();
        }
      } else {
        if (final && (quiet || elapsed+intro>=stops[active])) return finish();
        const time=final ? elapsed+intro :
          mix(intro,stops[active],clamp(elapsed/(hold*.83)));
        state=quiet?rest(active):{...rest(active),time,moving:true,clock:leg.duration+elapsed};
        if (!final && elapsed>=hold) {
          // Start a fresh clock even if some frames were delayed.
          beginLeg(leg.goal,now);
          frameId=requestAnimationFrame(run);
          return;
        }
      }
      revealPosition(state.pos);
      draw();
      frameId=requestAnimationFrame(run);
    }

    // Native buttons supply click for mouse, tap, Enter and Space.
    // No focus, hover, scroll or visibility event ever initiates a route.
    function activate(index) {
      if (destroyed || document.hidden || animation?.goal===index) return;
      if (index===active && (!animation || state.pos===index)) {
        if (animation && animation.goal!==active) finish();
        return;
      }
      cancelAnimationFrame(frameId);
      frameId=0;
      if (state.pos===index) return finish();
      // Optional strictly manual mode for hosts requiring one click per stop.
      const oneStep=root.dataset.stepMode==='single';
      const goal=oneStep ?
        (index>state.pos ? Math.floor(state.pos)+1 : Math.ceil(state.pos)-1) :
        index;
      beginLeg(goal,performance.now());
      root.removeAttribute('data-arrived');
      root.setAttribute('data-moving','');
      if (reduced()) run();
      else frameId=requestAnimationFrame(run);
    }


    function focusTab(i) {
      rove(i);
      tabs[i].focus({preventScroll:true});
      const wrap=scroll.getBoundingClientRect(), target=tabs[i].getBoundingClientRect();
      if (target.right>wrap.right) scroll.scrollLeft+=target.right-wrap.right+5;
      if (target.left<wrap.left) scroll.scrollLeft-=wrap.left-target.left+5;
    }
    list.setAttribute('role','tablist');
    tabs.forEach((btn,i)=>{
      btn.type='button';
      btn.id=uid+'tab-'+i;
      panels[i].id=uid+'panel-'+i;
      btn.setAttribute('role','tab');
      btn.setAttribute('aria-controls',panels[i].id);
      panels[i].setAttribute('role','tabpanel');
      panels[i].setAttribute('aria-labelledby',btn.id);
      btn.addEventListener('click',()=>activate(i),options);
      btn.addEventListener('keydown',event=>{
        const next={ArrowLeft:(i+7)%8,ArrowRight:(i+1)%8,Home:0,End:7}[event.key];
        if (next===undefined || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        focusTab(next);
      },options);
    });
    list.addEventListener('focusout',event=>{
      if (!list.contains(event.relatedTarget)) rove(active);
    },options);
    const motionChanged=()=>{if (animation && reduced()) finish();};
    motion.addEventListener('change',motionChanged,options);
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden && animation) finish();
    },options);
    const motionObserver=new MutationObserver(motionChanged);
    motionObserver.observe(root,{attributes:true,attributeFilter:['data-motion']});
    const watcher=new ResizeObserver(measure);
    const api={
      get value(){return stages[active];},
      get destination(){return stages[animation?.goal ?? active];},
      get isMoving(){return !!animation;},
      get keyPosition(){return state.pos;},
      destroy(){
        if (destroyed) return;
        destroyed=true;
        cancelAnimationFrame(frameId);animation=null;
        listeners.abort();watcher.disconnect();motionObserver.disconnect();
        media.close();
        root.removeAttribute('data-ready');root.removeAttribute('data-moving');root.removeAttribute('data-arrived');
        markTarget(-1);
        list.removeAttribute('role');
        tabs.forEach((btn,i)=>{
          ['id','role','aria-selected','aria-controls','tabindex'].forEach(n=>btn.removeAttribute(n));
          ['id','role','aria-labelledby','hidden'].forEach(n=>panels[i].removeAttribute(n));
        });
        poster.hidden=false;
        route.width=scene.width=1;
        instances.delete(root);
      }
    };
    instances.set(root,api);
    visited.add(0);
    show(0);
    root.setAttribute('data-ready','');
    measure();
    media.request('discover');
    watcher.observe(route);watcher.observe(scene);
    document.fonts?.ready.then(()=>{ if(!destroyed) measure(); });
    return api;
  }

  function mountAll(scope=document) {
    return Array.from(scope.querySelectorAll('[data-ros-journey]'),mount).filter(Boolean);
  }
  window.RentalOSJourney=Object.freeze({mount,mountAll});
  if (!source.hasAttribute('data-manual')) {
    if (document.readyState==='loading') {
      document.addEventListener('DOMContentLoaded',()=>mountAll(),{once:true});
    } else mountAll();
  }
  document.dispatchEvent(new Event('rentalos-journey-ready'));
})();
