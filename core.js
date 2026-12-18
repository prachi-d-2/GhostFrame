/* GhostFrame: crop geometry, face geometry and canvas beauty rendering.
   All coordinates are mapped from the actual source image to the final frame.
   No CSS-only effects: the same renderer is used for preview and JPEG export. */
(function (root) {
  'use strict';
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const presets = {
    off: {smooth:0, circles:0, lipstick:0, blush:0, brightness:0, glow:0},
    natural:{smooth:28,circles:30,lipstick:12,blush:12,brightness:8,glow:5},
    glam:{smooth:48,circles:50,lipstick:45,blush:35,brightness:12,glow:12},
    strong:{smooth:80,circles:75,lipstick:70,blush:55,brightness:20,glow:22}
  };
  const keys = Object.keys(presets.off);
  const OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
  const LIP = [61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146];
  const INNER = [78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95];
  const EYES = [
    [33,246,161,160,159,158,157,173,133,155,154,153,145,144,163,7],
    [263,466,388,387,386,385,384,398,362,382,381,380,374,373,390,249]
  ];
  const BROWS = [[70,63,105,66,107,55,65,52,53,46],[300,293,334,296,336,285,295,282,283,276]];
  function ratio(value, w, h) {
    if(value === 'full') return w > 0 && h > 0 ? w/h : 3/4;
    const [a,b] = value.split(':').map(Number);
    return a>0 && b>0 ? a/b : 3/4;
  }
  function crop(w,h,r,zoom=1) {
    if(!(w>0&&h>0&&r>0)) throw new Error('Camera frame is empty');
    const width = Math.min(w,h*r) / Math.max(1,zoom);
    const height = width/r;
    return {x:(w-width)/2,y:(h-height)/2,width,height};
  }
  function dimensions(c, maxSide = Infinity) {
    const s=Math.min(1,maxSide/Math.max(c.width,c.height));
    return {width:Math.max(1,Math.round(c.width*s)),height:Math.max(1,Math.round(c.height*s))};
  }
  function fit(w,h,r) {
    const width=Math.max(1,Math.min(w,h*r));
    return {width,height:width/r};
  }
  function point(p, sourceW, sourceH, c, w, h, mirror=false) {
    return {x:(mirror?1-(p.x*sourceW-c.x)/c.width:(p.x*sourceW-c.x)/c.width)*w,
      y:(p.y*sourceH-c.y)/c.height*h};
  }
  function referencePoint(p, width,height, baseWidth,baseHeight,scale,rotation,mirror,x,y) {
    const dx=(p.x-.5)*baseWidth*scale,dy=(p.y-.5)*baseHeight*scale;
    return {x:width/2+x+(dx*Math.cos(rotation)-dy*Math.sin(rotation))*(mirror?-1:1),
      y:height/2+y+dx*Math.sin(rotation)+dy*Math.cos(rotation)};
  }
  function lensKind(label='') {
    if(/ultra[\s-]*wide|ultrawide|0[.,]5\s*[×x]/i.test(label)) return 'ultra';
    if(/telephoto|tele\s*lens/i.test(label)) return 'tele';
    if(/front|selfie|facetime|user facing/i.test(label)) return 'front';
    if(/triple|dual|virtual/i.test(label)) return 'virtual';
    if(/back|rear|wide|environment/i.test(label)) return 'main';
    return 'unknown';
  }
  const anyBeauty = b => keys.some(k=>Number(b[k])>0);
  const faceBeauty = b => ['smooth','circles','lipstick','blush'].some(k=>Number(b[k])>0);
  const hex = (s,a) => {
    const m = /^#([0-9a-f]{6})$/i.exec(s);
    const n = m ? parseInt(m[1],16) : 0xc45c76;
    return 'rgba('+[(n>>16)&255,(n>>8)&255,n&255,a].join(',')+')';
  };
  function path(ctx,pts,indices) {
    const p=pts[indices[0]]; ctx.moveTo(p.x,p.y);
    for(let i=1;i<indices.length;i++){const n=pts[indices[i]];ctx.lineTo(n.x,n.y)}
    ctx.closePath();
  }
  function dist(a,b) {return Math.hypot(a.x-b.x,a.y-b.y)}
  function ellipseGlow(ctx,x,y,rx,ry,rotation,color,alpha) {
    if(rx<1||ry<1||!Number.isFinite(x+y+rx+ry))return;
    ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(rx,ry);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,hex(color,alpha));g.addColorStop(.48,hex(color,alpha*.65));g.addColorStop(1,hex(color,0));
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function makeRenderer() {
    // Reuse a tiny downsampled canvas instead of expensive per-frame pixel readback.
    // This avoids relying on CanvasRenderingContext2D.filter (uneven Safari support).
    const small=document.createElement('canvas');
    const smallCtx=small.getContext('2d');
    return function render(source,sourceW,sourceH,target,c,mirror,landmarks,b,lips,cheeks){
      const ctx=target.getContext('2d',{alpha:false}), w=target.width,h=target.height;
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
      if(mirror){ctx.translate(w,0);ctx.scale(-1,1)}
      ctx.drawImage(source,c.x,c.y,c.width,c.height,0,0,w,h);ctx.restore();
      if(!anyBeauty(b))return;
      if(landmarks && landmarks.length>=468 && faceBeauty(b)){
        const pts=landmarks.map(p=>point(p,sourceW,sourceH,c,w,h,mirror));
        const faceWidth=dist(pts[234],pts[454]),faceHeight=dist(pts[10],pts[152]);
        if(faceWidth>10&&faceHeight>10&&Number.isFinite(faceWidth+faceHeight)){
          const strength=k=>clamp(Number(b[k])||0,0,100)/100;
          const angle=Math.atan2(pts[263].y-pts[33].y,pts[263].x-pts[33].x);
          // Smoothing: low-frequency image restricted to facial skin; eyes,
          // eyebrows and lips are excluded. It is deliberately not a full-frame blur.
          if(b.smooth){
            const p=OVAL.map(i=>pts[i]);
            const left=clamp(Math.floor(Math.min(...p.map(q=>q.x))),0,w);
            const right=clamp(Math.ceil(Math.max(...p.map(q=>q.x))),0,w);
            const top=clamp(Math.floor(Math.min(...p.map(q=>q.y))),0,h);
            const bottom=clamp(Math.ceil(Math.max(...p.map(q=>q.y))),0,h);
            const rw=right-left,rh=bottom-top;
            if(rw>2&&rh>2){
              const step=Math.max(2,faceWidth*(.015+.045*strength('smooth')));
              const sw=Math.max(2,Math.round(rw/step)),sh=Math.max(2,Math.round(rh/step));
              if(small.width!==sw)small.width=sw;
              if(small.height!==sh)small.height=sh;
              smallCtx.imageSmoothingEnabled=true;smallCtx.imageSmoothingQuality='high';
              smallCtx.drawImage(target,left,top,rw,rh,0,0,sw,sh);
              ctx.save();ctx.beginPath();path(ctx,pts,OVAL);for(const hole of [...EYES,...BROWS,LIP])path(ctx,pts,hole);
              ctx.clip('evenodd');ctx.globalAlpha=strength('smooth')*.66;ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
              ctx.drawImage(small,0,0,sw,sh,left,top,rw,rh);ctx.restore();
            }
          }
          // Under-eye brightening uses soft localized gradients, not whitening the eyeball.
          if(b.circles){
            ctx.save();ctx.beginPath();path(ctx,pts,OVAL);for(const eye of EYES)path(ctx,pts,eye);ctx.clip('evenodd');
            for(const [a,d,e] of [[145,33,133],[374,263,362]]){
              const p=pts[a],eyeW=dist(pts[d],pts[e]),chin=pts[152];
              const len=dist(p,chin)||1;
              const x=p.x+(chin.x-p.x)/len*eyeW*.17,y=p.y+(chin.y-p.y)/len*eyeW*.17;
              ctx.globalCompositeOperation='screen';ellipseGlow(ctx,x,y,eyeW*.64,eyeW*.32,angle,'#e9b9a2',strength('circles')*.32);
            }
            ctx.restore();
          }
          if(b.blush){
            ctx.save();ctx.beginPath();path(ctx,pts,OVAL);for(const hole of [...EYES,LIP])path(ctx,pts,hole);ctx.clip('evenodd');
            ctx.globalCompositeOperation='soft-light';
            for(const i of [50,280]){
              const p=pts[i];ellipseGlow(ctx,p.x,p.y,faceWidth*.20,faceHeight*.095,angle,cheeks,strength('blush')*.85);
            }
            ctx.restore();
          }
          if(b.lipstick){
            ctx.save();ctx.beginPath();path(ctx,pts,LIP);path(ctx,pts,INNER);ctx.clip('evenodd');
            ctx.globalCompositeOperation='soft-light';ctx.fillStyle=hex(lips,strength('lipstick')*.92);ctx.fillRect(0,0,w,h);
            ctx.globalCompositeOperation='source-over';ctx.fillStyle=hex(lips,strength('lipstick')*.24);ctx.fillRect(0,0,w,h);ctx.restore();
          }
        }
      }
      // Screen blend preserves shadows better than an opaque white overlay.
      if(b.brightness){ctx.save();ctx.globalCompositeOperation='screen';ctx.fillStyle=hex('#fff1e6',clamp(b.brightness,0,100)*.0025);ctx.fillRect(0,0,w,h);ctx.restore()}
      if(b.glow){ctx.save();ctx.globalCompositeOperation='screen';ctx.fillStyle=hex('#f6cfe8',clamp(b.glow,0,100)*.0018);ctx.fillRect(0,0,w,h);ctx.restore()}
    };
  }
  const api={clamp,presets,keys,ratio,crop,dimensions,fit,point,referencePoint,lensKind,anyBeauty,faceBeauty,makeRenderer,dist};
  root.GhostCore=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
