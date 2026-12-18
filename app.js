'use strict';
const C=GhostCore,L=GhostLibrary,$=id=>document.getElementById(id);
const video=$('camera'), preview=$('beautyPreview'), frame=$('cameraArea'), viewfinder=$('viewfinder'), ref=$('reference');
const state={
  stream:null,track:null,devices:[],facing:'user',cameraBusy:false,epoch:0,ratio:'3:4',digitalZoom:1,mirror:true,
  reference:null,referenceURL:null,referenceId:null,referenceName:'',refGeneration:0,refPoints:null,
  transform:{x:0,y:0,scale:1,rotation:0,mirror:false,hidden:false,baseWidth:0,baseHeight:0},
  beauty:{...C.presets.off},before:false,lipColor:'#bf536d',blushColor:'#e98791',
  livePoints:null,liveAt:0,captureBusy:false,modelState:'idle',modelError:null
};
const render=C.makeRenderer(), detectionCanvas=document.createElement('canvas');
const status=message=>$('appStatus').textContent=message;
const setBeautyStatus=message=>{if($('beautyStatus').textContent!==message)$('beautyStatus').textContent=message};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hasFrame=()=>!!(state.track&&state.track.readyState==='live'&&video.readyState>=2&&video.videoWidth&&video.videoHeight);
const isMirrored=()=>state.facing==='user'&&state.mirror;
const actualRatio=()=>C.ratio(state.ratio,video.videoWidth,video.videoHeight);
const frameCrop=()=>C.crop(video.videoWidth,video.videoHeight,actualRatio(),state.digitalZoom);
const currentBeauty=()=>state.before?C.presets.off:state.beauty;
const readyForCapture=()=>hasFrame()&&!state.cameraBusy&&!state.captureBusy;
function refreshShutter(){$('capture').disabled=!readyForCapture();$('switchCamera').disabled=state.cameraBusy||state.captureBusy;$('startCamera').disabled=state.cameraBusy||state.captureBusy}
function loadSettings(){
  try{
    const s=JSON.parse(localStorage.getItem('ghostframeSettingsV4')||'{}');
    if([...$('aspect').options].some(o=>o.value===s.ratio))state.ratio=s.ratio;
    for(const k of C.keys)if(Number.isFinite(s.beauty?.[k]))state.beauty[k]=C.clamp(s.beauty[k],0,100);
    if(/^#[0-9a-f]{6}$/i.test(s.lipColor))state.lipColor=s.lipColor;
    if(/^#[0-9a-f]{6}$/i.test(s.blushColor))state.blushColor=s.blushColor;
    if(typeof s.mirror==='boolean')state.mirror=s.mirror;
  }catch{}
}
function saveSettings(){try{localStorage.setItem('ghostframeSettingsV4',JSON.stringify({ratio:state.ratio,beauty:state.beauty,lipColor:state.lipColor,blushColor:state.blushColor,mirror:state.mirror}))}catch{}}
function layout(){
  const oldW=frame.clientWidth,oldH=frame.clientHeight;
  const sizes=C.fit(Math.max(1,viewfinder.clientWidth-8),Math.max(1,viewfinder.clientHeight),actualRatio());
  frame.style.width=sizes.width+'px';frame.style.height=sizes.height+'px';
  if(oldW&&oldH){state.transform.x*=frame.clientWidth/oldW;state.transform.y*=frame.clientHeight/oldH}
  updateBaseSize();updateVideoCSS();updateAlignment();
}
function updateVideoCSS(){video.style.transform='scale('+((isMirrored()?-1:1)*state.digitalZoom)+','+state.digitalZoom+')'}
function setAspect(value){
  if(state.captureBusy)return;
  state.ratio=value;$('aspect').value=value;$('quickAspect').textContent=value==='full'?'Full':value;
  $('ratioLabel').textContent=value==='full'?'Full frame':value;saveSettings();layout();
}
$('aspect').onchange=e=>setAspect(e.target.value);
$('quickAspect').onclick=()=>{
  const all=[...$('aspect').options].map(o=>o.value);setAspect(all[(all.indexOf(state.ratio)+1)%all.length]);
};
let layoutQueued=false;
function queueLayout(){if(!layoutQueued){layoutQueued=true;requestAnimationFrame(()=>{layoutQueued=false;layout()})}}
new ResizeObserver(queueLayout).observe(viewfinder);
video.addEventListener('resize',queueLayout);
window.addEventListener('orientationchange',queueLayout);
document.querySelectorAll('.tab').forEach(btn=>btn.onclick=()=>{
  document.querySelectorAll('.tab').forEach(t=>{t.classList.toggle('active',t===btn);t.setAttribute('aria-selected',String(t===btn));$(t.dataset.panel).classList.toggle('hidden',t!==btn)});
  queueLayout();
});

// CAMERA: never claim that a digital crop is a separate physical lens.
function stopCamera(){
  state.epoch++;state.livePoints=null;state.liveAt=0;
  if(state.stream)state.stream.getTracks().forEach(t=>t.stop());
  state.stream=null;state.track=null;video.srcObject=null;preview.classList.add('hidden');refreshShutter();
}
function deviceName(d,i=0){return d?.label||'Camera '+(i+1)}
async function scanDevices(){
  try{state.devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId)}catch{state.devices=[]}
  const select=$('lensSelect'),id=state.track?.getSettings?.().deviceId;
  select.replaceChildren(new Option('Select exposed camera',''));
  state.devices.forEach((d,i)=>select.add(new Option(deviceName(d,i),d.deviceId)));
  if(id&&state.devices.some(d=>d.deviceId===id))select.value=id;
  select.disabled=!state.track||!state.devices.length||state.cameraBusy;
  updateLensUI();
}
function lensFor(kind){return state.devices.find(d=>C.lensKind(d.label)===kind)}
function zoomRange(){
  try{
    const z=state.track?.getCapabilities?.().zoom;
    return z&&Number.isFinite(z.min)&&Number.isFinite(z.max)&&z.max>=z.min?z:null;
  }catch{return null}
}
function updateLensUI(){
  const z=zoomRange(),sett=state.track?.getSettings?.()||{},label=state.track?.label||state.devices.find(d=>d.deviceId===sett.deviceId)?.label|| (state.track?(state.facing==='user'?'Front camera':'Rear camera'):'Camera off');
  const actual=Number.isFinite(sett.zoom)?sett.zoom:null;
  $('lensLabel').textContent=label+(actual!==null?' · '+Number(actual.toFixed(2))+'×':'')+(state.digitalZoom>1?' · crop '+state.digitalZoom.toFixed(1)+'×':'');
  const slider=$('cameraZoom');
  slider.disabled=!z||z.max===z.min||state.cameraBusy;
  slider.min=z?.min??1;slider.max=z?.max??1;slider.step=z?.step||.01;slider.value=actual??z?.min??1;
  $('cameraZoomValue').textContent=actual!==null?Number(actual.toFixed(2))+'×':'—';
  const rear=state.facing==='environment';
  $('ultrawide').disabled=!state.track||state.cameraBusy||(!lensFor('ultra')&&!(rear&&z&&z.min<=.5&&z.max>=.5));
  $('normalLens').disabled=!state.track||state.cameraBusy;
  $('teleLens').disabled=!state.track||state.cameraBusy||!lensFor('tele');
  const kind=C.lensKind(label);
  $('ultrawide').classList.toggle('active',kind==='ultra'||(rear&&actual!==null&&Math.abs(actual-.5)<.03));
  $('normalLens').classList.toggle('active',rear&&kind==='main'&&(actual===null||Math.abs(actual-1)<.03));
  $('teleLens').classList.toggle('active',kind==='tele');
  $('lensHelp').textContent=state.track?
    (lensFor('ultra')?'Ultra-wide camera exposed.':rear&&z?.min<=.5?'Browser exposes zoom down to 0.5×; physical lens choice is controlled by the browser.':'0.5× unavailable unless the browser exposes an ultra-wide camera or zoom down to 0.5×.')+
    ' Camera zoom may be optical or digital; digital crop is separate.':'Start camera to discover available lenses.';
}
async function startCamera({facing=state.facing,deviceId=null}={}){
  if(state.cameraBusy||state.captureBusy)return false;
  if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){status('Camera needs HTTPS (or localhost).');return false}
  state.cameraBusy=true;stopCamera();$('cameraPrompt').classList.remove('hidden');refreshShutter();status('Opening camera…');
  try{
    const constraints={width:{ideal:1920},height:{ideal:1440},frameRate:{ideal:30,max:30}};
    if(deviceId)constraints.deviceId={exact:deviceId};else constraints.facingMode={exact:facing};
    let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:constraints})}
    catch(e){
      if(deviceId||!['OverconstrainedError','NotFoundError'].includes(e.name))throw e;
      constraints.facingMode={ideal:facing};stream=await navigator.mediaDevices.getUserMedia({audio:false,video:constraints});
    }
    state.stream=stream;state.track=stream.getVideoTracks()[0];
    if(!state.track)throw new Error('No video track');
    const kind=C.lensKind(state.track.label);
    state.facing=state.track.getSettings?.().facingMode||(kind==='front'?'user':['ultra','main','tele','virtual'].includes(kind)?'environment':facing);
    video.srcObject=stream;await video.play();
    state.digitalZoom=1;$('digitalZoom').value=1;$('digitalZoomValue').textContent='1×';
    const openedTrack=state.track;
    openedTrack.addEventListener('ended',()=>{if(state.track!==openedTrack)return;stopCamera();$('cameraPrompt').classList.remove('hidden');status('Camera stopped. Tap Start camera.');updateLensUI()});
    $('cameraPrompt').classList.add('hidden');status('Camera ready');await scanDevices();layout();return true;
  }catch(e){
    console.warn('Camera:',e);stopCamera();
    status(e.name==='NotAllowedError'?'Camera permission denied. Allow camera access in Safari/browser settings.':e.name==='NotReadableError'?'Camera in use. Close other camera apps and retry.':'Camera unavailable. Try Flip or Restart camera.');
    return false;
  }finally{state.cameraBusy=false;await scanDevices();refreshShutter()}
}
$('startCamera').onclick=()=>startCamera();
$('retryCamera').onclick=()=>startCamera();
$('switchCamera').onclick=()=>startCamera({facing:state.facing==='user'?'environment':'user'});
$('lensSelect').onchange=e=>{const d=state.devices.find(d=>d.deviceId===e.target.value);if(d){const kind=C.lensKind(d.label);startCamera({deviceId:d.deviceId,facing:kind==='front'?'user':kind==='unknown'?state.facing:'environment'})}};
$('digitalZoom').oninput=e=>{state.digitalZoom=Number(e.target.value);$('digitalZoomValue').textContent=state.digitalZoom.toFixed(1)+'×';updateVideoCSS();updateLensUI();updateAlignment()};
let zoomBusy=false,pendingZoom=null;
async function applyZoom(value){
  const z=zoomRange();if(!z||!state.track)return;
  pendingZoom=C.clamp(value,z.min,z.max);
  if(zoomBusy)return;
  zoomBusy=true;
  try{
    while(pendingZoom!==null&&state.track){
      const t=state.track,requested=pendingZoom;pendingZoom=null;
      try{await t.applyConstraints({advanced:[{zoom:requested}]});const actual=t.getSettings().zoom;if(typeof actual!=='number'||Math.abs(actual-requested)>.08)status('Browser did not apply the requested camera zoom.');else status('Camera zoom: '+actual.toFixed(2)+'×')}
      catch(e){status('This camera did not accept the requested zoom.')}
      if(t!==state.track){pendingZoom=null;break}
    }
  }finally{zoomBusy=false;updateLensUI()}
}
$('cameraZoom').onchange=e=>applyZoom(Number(e.target.value));$('cameraZoom').oninput=e=>$('cameraZoomValue').textContent=Number(e.target.value).toFixed(2)+'×';
$('ultrawide').onclick=async()=>{const d=lensFor('ultra');if(d)await startCamera({facing:'environment',deviceId:d.deviceId});else if(state.facing==='environment')await applyZoom(.5)};
$('normalLens').onclick=async()=>{const d=lensFor('main');if(d)await startCamera({facing:'environment',deviceId:d.deviceId});else if(state.facing!=='environment'||C.lensKind(state.track?.label)==='ultra'||C.lensKind(state.track?.label)==='tele')await startCamera({facing:'environment'});if(zoomRange()?.min<=1&&zoomRange()?.max>=1)await applyZoom(1)};
$('teleLens').onclick=()=>{const d=lensFor('tele');if(d)startCamera({facing:'environment',deviceId:d.deviceId})};
$('mirrorSelfie').onclick=()=>{state.mirror=!state.mirror;syncMirror();saveSettings();updateVideoCSS();updateAlignment()};
function syncMirror(){$('mirrorSelfie').setAttribute('aria-pressed',String(state.mirror));$('mirrorSelfie').textContent='Mirror selfie: '+(state.mirror?'on':'off')}
navigator.mediaDevices?.addEventListener?.('devicechange',scanDevices);
video.addEventListener('loadeddata',refreshShutter);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){state.livePoints=null;state.liveAt=0}
  else if(state.stream&&(!state.track||state.track.readyState!=='live')){stopCamera();$('cameraPrompt').classList.remove('hidden');status('Tap Start camera to resume')}
});
window.addEventListener('pagehide',stopCamera);

// REFERENCE OVERLAY: move, pinch and rotate using Pointer Events.
function updateBaseSize(){
  if(!state.reference)return;
  const r=state.reference.naturalWidth/state.reference.naturalHeight,d=C.fit(frame.clientWidth,frame.clientHeight,r);
  state.transform.baseWidth=d.width;state.transform.baseHeight=d.height;
  ref.style.width=d.width+'px';ref.style.height=d.height+'px';updateOverlay();
}
function updateOverlay(){
  const t=state.transform;
  ref.style.transform='translate(calc(-50% + '+t.x+'px), calc(-50% + '+t.y+'px)) scaleX('+(t.mirror?-1:1)+') scale('+t.scale+') rotate('+t.rotation+'rad)';
  ref.classList.toggle('hidden',!state.reference||t.hidden);
  $('scale').value=Math.round(t.scale*100);$('scaleValue').textContent=Math.round(t.scale*100)+'%';
  updateAlignment();
}
function resetOverlay(){Object.assign(state.transform,{x:0,y:0,scale:1,rotation:0});updateOverlay()}
$('resetOverlay').onclick=resetOverlay;
$('opacity').oninput=e=>{ref.style.opacity=Number(e.target.value)/100;$('opacityValue').textContent=e.target.value+'%'};
$('scale').oninput=e=>{state.transform.scale=Number(e.target.value)/100;updateOverlay()};
$('mirrorReference').onclick=()=>{state.transform.mirror=!state.transform.mirror;$('mirrorReference').setAttribute('aria-pressed',String(state.transform.mirror));updateOverlay()};
$('hideReference').onclick=()=>{state.transform.hidden=!state.transform.hidden;$('hideReference').setAttribute('aria-pressed',String(state.transform.hidden));$('hideReference').textContent=state.transform.hidden?'Show':'Hide';updateOverlay()};
$('clearReference').onclick=()=>{
  ++state.refGeneration;
  if(state.referenceURL)URL.revokeObjectURL(state.referenceURL);
  state.reference=null;state.referenceURL=null;state.referenceId=null;state.refPoints=null;
  ref.removeAttribute('src');ref.classList.add('hidden');
  state.transform.hidden=false;$('hideReference').setAttribute('aria-pressed','false');$('hideReference').textContent='Hide';
  resetOverlay();status('Reference cleared');updateAlignment();syncBeauty();
};
$('toggleGrid').onclick=()=>{const on=$('guideGrid').classList.toggle('hidden')===false;$('toggleGrid').setAttribute('aria-pressed',String(on))};
const pointers=new Map();
let gesture=null;
function gestureMetrics(){
  const a=[...pointers.values()];if(!a.length)return null;
  if(a.length===1)return{x:a[0].x,y:a[0].y,d:0,a:0};
  return{x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2,d:C.dist(a[0],a[1]),a:Math.atan2(a[1].y-a[0].y,a[1].x-a[0].x)};
}
$('overlayLayer').onpointerdown=e=>{if(!state.reference||state.transform.hidden)return;if(pointers.size>=2)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});e.currentTarget.setPointerCapture(e.pointerId);gesture=gestureMetrics()};
$('overlayLayer').onpointermove=e=>{
  if(!pointers.has(e.pointerId)||!gesture)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const next=gestureMetrics(),t=state.transform;
  t.x+=next.x-gesture.x;t.y+=next.y-gesture.y;
  if(next.d>1&&gesture.d>1){t.scale=C.clamp(t.scale*next.d/gesture.d,.2,3);t.rotation+=(next.a-gesture.a)*(t.mirror?-1:1)}
  gesture=next;updateOverlay();
};
function endPointer(e){pointers.delete(e.pointerId);gesture=gestureMetrics()}
for(const event of ['pointerup','pointercancel','lostpointercapture'])$('overlayLayer').addEventListener(event,endPointer);
function imageFromBlob(blob){return new Promise((resolve,reject)=>{const img=new Image(),url=URL.createObjectURL(blob);img.onload=()=>resolve({img,url});img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Unable to decode image. Try JPG or PNG.'))};img.src=url})}
async function loadReference(blob,name='Reference',id=null){
  const generation=++state.refGeneration;
  try{
    const {img,url}=await imageFromBlob(blob);
    if(generation!==state.refGeneration){URL.revokeObjectURL(url);return}
    if(state.referenceURL)URL.revokeObjectURL(state.referenceURL);
    state.reference=img;state.referenceURL=url;state.referenceId=id;state.referenceName=name.replace(/\.[^.]+$/,'');state.refPoints=null;
    ref.src=url;state.transform.mirror=false;state.transform.hidden=false;$('mirrorReference').setAttribute('aria-pressed','false');$('hideReference').setAttribute('aria-pressed','false');$('hideReference').textContent='Hide';resetOverlay();updateBaseSize();
    status('Reference loaded');updateAlignment();scheduleTracking();
  }catch(e){status(e.message)}
}
$('chooseReference').onclick=()=>$('referencePicker').click();
$('referencePicker').onchange=e=>{const file=e.target.files[0];if(file)loadReference(file,file.name);e.target.value=''};

// FACE TRACKING FIX: use the newer Tasks Vision CPU model, not the legacy
// GPU FaceMesh graph that failed to initialize on some iPhones.
let mesh=null,meshPromise=null,detectBusy=false,referenceAnalyzed=-1;
const TASKS_LOCAL=new URL('./vendor/face_landmarker/',document.baseURI).href;
const TASKS_CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/';
const MODEL_CDN='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const detectionContext=detectionCanvas.getContext('2d',{willReadFrequently:true});
const retryTracking=document.createElement('button');
retryTracking.type='button';
retryTracking.textContent='Retry face tracking';
retryTracking.className='hidden';
$('beautyStatus').insertAdjacentElement('afterend',retryTracking);

async function createFaceLandmarker(base,modelPath){
  const {FaceLandmarker,FilesetResolver}=await import(new URL('vision_bundle.mjs',base).href);
  const files=await FilesetResolver.forVisionTasks(new URL('wasm/',base).href.replace(/\/$/,''));
  return FaceLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:modelPath,delegate:'CPU'},
    runningMode:'IMAGE',
    numFaces:1,
    minFaceDetectionConfidence:.35,
    minFacePresenceConfidence:.35,
    minTrackingConfidence:.4,
    outputFaceBlendshapes:false,
    outputFacialTransformationMatrixes:false
  });
}

function initMesh(){
  if(mesh)return Promise.resolve(mesh);
  if(meshPromise)return meshPromise;
  state.modelState='loading';
  retryTracking.classList.add('hidden');
  setBeautyStatus('Loading updated face tracking…');
  meshPromise=(async()=>{
    const sources=[
      {base:TASKS_LOCAL,model:new URL('face_landmarker.task',TASKS_LOCAL).href,name:'local'},
      {base:TASKS_CDN,model:MODEL_CDN,name:'online fallback'}
    ];
    let lastError;
    for(const source of sources){
      try{
        const model=await createFaceLandmarker(source.base,source.model);
        mesh=model;state.modelState='ready';state.modelError=null;
        state.trackingSource=source.name;
        setBeautyStatus('Face tracking ready ('+source.name+') · look at the camera');
        return model;
      }catch(error){
        lastError=error;
        console.warn('Face tracking '+source.name+' failed:',error);
        if(source.name==='local')setBeautyStatus('Local model unavailable · trying online fallback…');
      }
    }
    throw lastError||new Error('Unable to initialize face model');
  })().catch(error=>{
    state.modelState='error';state.modelError=error;state.livePoints=null;state.liveAt=0;
    const detail=String(error?.message||error).replace(/\s+/g,' ').slice(0,140);
    setBeautyStatus('Face tracking unavailable: '+detail+' · Retry online.');
    retryTracking.classList.remove('hidden');
    console.error('Face tracking initialization failed:',error);updateAlignment();
    return null;
  }).finally(()=>{meshPromise=null});
  return meshPromise;
}

function trackingFailed(error){
  console.warn('Face tracking inference:',error);
  if(mesh){try{mesh.close()}catch{}}
  mesh=null;state.modelState='error';state.modelError=error;
  state.livePoints=null;state.liveAt=0;referenceAnalyzed=-1;
  setBeautyStatus('Face tracking failed: '+String(error?.message||error).slice(0,140)+' · Tap Retry.');
  retryTracking.classList.remove('hidden');
}

retryTracking.onclick=()=>{
  if(detectBusy||state.captureBusy||state.modelState==='loading')return;
  state.modelState='idle';state.modelError=null;referenceAnalyzed=-1;
  initMesh();
};

// Detect in the actual visible camera crop first, then retry the whole image
// and a centered crop if needed. Convert the result back to full-source
// normalized coordinates, so beauty and reference alignment still work.
async function infer(source,w,h,visibleCrop=null){
  const model=await initMesh();
  if(!model||!w||!h)return null;
  const full={x:0,y:0,width:w,height:h};
  const center={x:w*.15,y:h*.15,width:w*.7,height:h*.7};
  const candidates=[visibleCrop||full,full,center];
  const seen=new Set();
  for(const region of candidates){
    if(region.width<2||region.height<2)continue;
    const key=[region.x,region.y,region.width,region.height].map(Math.round).join(',');
    if(seen.has(key))continue;seen.add(key);
    const d=C.dimensions(region,640);
    if(detectionCanvas.width!==d.width)detectionCanvas.width=d.width;
    if(detectionCanvas.height!==d.height)detectionCanvas.height=d.height;
    detectionContext.setTransform(1,0,0,1,0,0);
    detectionContext.clearRect(0,0,d.width,d.height);
    detectionContext.drawImage(source,region.x,region.y,region.width,region.height,0,0,d.width,d.height);
    // Explicit pixel data avoids depending on direct live-video texture upload.
    const rgba=detectionContext.getImageData(0,0,d.width,d.height);
    const detected=model.detect(rgba).faceLandmarks?.[0];
    if(detected&&detected.length>=468){
      return detected.map(p=>({
        x:(region.x+p.x*region.width)/w,
        y:(region.y+p.y*region.height)/h,
        z:(p.z||0)*region.width/w
      }));
    }
  }
  return null;
}

function trackingWanted(){return (!!state.reference&&!state.transform.hidden)||C.faceBeauty(state.beauty)}
function modalOpen(){return !$('savedModal').classList.contains('hidden')||!$('comparisonModal').classList.contains('hidden')}
function scheduleTracking(){if(trackingWanted()&&state.modelState!=='error')initMesh()}
let lastInference=0;
async function detectTick(){
  if(document.hidden||modalOpen()||detectBusy||state.captureBusy||!trackingWanted()||state.modelState==='error')return;
  if(performance.now()-lastInference<220)return;
  if(!state.reference&&!hasFrame())return;
  lastInference=performance.now();detectBusy=true;
  try{
    if(state.reference&&referenceAnalyzed!==state.refGeneration){
      const gen=state.refGeneration,img=state.reference;
      const points=await infer(img,img.naturalWidth,img.naturalHeight);
      if(state.modelState==='error')return;
      if(gen===state.refGeneration){state.refPoints=points;referenceAnalyzed=gen}
    }else if(hasFrame()){
      const epoch=state.epoch;
      const points=await infer(video,video.videoWidth,video.videoHeight,frameCrop());
      if(state.modelState==='error')return;
      if(epoch===state.epoch&&!document.hidden&&!modalOpen()){
        state.livePoints=points;state.liveAt=performance.now();
        setBeautyStatus(points?'Face detected · beauty effects active':'No face detected · move closer and face the camera in good light');
      }
    }
  }catch(error){trackingFailed(error)}
  finally{detectBusy=false;updateAlignment()}
}
setInterval(detectTick,130);
function recentPoints(){return performance.now()-state.liveAt<1100?state.livePoints:null}
function updateAlignment(){
  let message='Select a reference to align';
  if(state.reference){
    if(state.modelState==='error')message='Face tracking unavailable · manual overlay still works';
    else if(referenceAnalyzed!==state.refGeneration)message='Checking reference face…';
    else if(!state.refPoints)message='No face in reference · align manually';
    else if(!recentPoints()||!hasFrame())message='Position your face inside the frame';
    else{
      const w=frame.clientWidth,h=frame.clientHeight,t=state.transform,c=frameCrop();
      const a=i=>C.referencePoint(state.refPoints[i],w,h,t.baseWidth,t.baseHeight,t.scale,t.rotation,t.mirror,t.x,t.y);
      const b=i=>C.point(state.livePoints[i],video.videoWidth,video.videoHeight,c,w,h,isMirrored());
      const mean=(p,q)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
      const ea=mean(a(33),a(263)),eb=mean(b(33),b(263)),dx=(eb.x-ea.x)/w,dy=(eb.y-ea.y)/h;
      const sa=C.dist(a(33),a(263)),sb=C.dist(b(33),b(263));
      const tilt=p=>{const v=[p(33),p(263)].sort((x,y)=>x.x-y.x);return Math.atan2(v[1].y-v[0].y,v[1].x-v[0].x)};
      if(Math.abs(dx)>.055)message=dx>0?'Move left in the frame':'Move right in the frame';
      else if(Math.abs(dy)>.055)message=dy>0?'Move up in the frame':'Move down in the frame';
      else if(sa>5&&Math.abs(sb/sa-1)>.17)message=sb<sa?'Move closer':'Move farther away';
      else if(Math.abs(tilt(a)-tilt(b))>.16)message='Match the head tilt';
      else message='Face alignment looks good ✓';
    }
  }
  if($('alignmentStatus').textContent!==message)$('alignmentStatus').textContent=message;
}

// BEAUTY: all effects are processed in the same canvas pipeline for preview/save.
const beautyLabels={smooth:'Skin smoothing',circles:'Under-eye lift',lipstick:'Lipstick',blush:'Blush',brightness:'Brighten',glow:'Soft glow'};
for(const k of C.keys){
  const row=document.createElement('div');row.className='slider-row';
  const label=document.createElement('label');label.htmlFor='beauty-'+k;label.textContent=beautyLabels[k];
  const input=document.createElement('input');Object.assign(input,{id:'beauty-'+k,type:'range',min:0,max:100,step:1,value:0});
  const out=document.createElement('output');out.id='beauty-value-'+k;
  input.oninput=()=>{state.beauty[k]=Number(input.value);state.before=false;syncBeauty();saveSettings();scheduleTracking()};
  row.append(label,input,out);$('beautyControls').append(row);
}
function syncBeauty(){
  for(const k of C.keys){$('beauty-'+k).value=state.beauty[k];$('beauty-value-'+k).textContent=state.beauty[k]+'%'}
  document.querySelectorAll('[data-preset]').forEach(b=>b.classList.toggle('active',C.keys.every(k=>state.beauty[k]===C.presets[b.dataset.preset][k])));
  $('lipColor').value=state.lipColor;$('blushColor').value=state.blushColor;
  $('compareBeauty').setAttribute('aria-pressed',String(state.before));$('compareBeauty').textContent=state.before?'Show effects':'Before / after';
  if(!trackingWanted()&&state.modelState!=='error')setBeautyStatus('Face tracking starts when local effects are enabled.');
}
function setPreset(name){state.beauty={...C.presets[name]};state.before=false;syncBeauty();saveSettings();scheduleTracking()}
document.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>setPreset(b.dataset.preset));
$('resetBeauty').onclick=()=>{state.lipColor='#bf536d';state.blushColor='#e98791';setPreset('off')};
$('compareBeauty').onclick=()=>{state.before=!state.before;syncBeauty()};
$('lipColor').oninput=e=>{state.lipColor=e.target.value;saveSettings()};
$('blushColor').oninput=e=>{state.blushColor=e.target.value;saveSettings()};
let lastPreview=0;
function renderPreview(now){
  requestAnimationFrame(renderPreview);
  if(document.hidden||modalOpen()||!hasFrame()||!C.anyBeauty(currentBeauty())){preview.classList.add('hidden');return}
  if(now-lastPreview<42)return;
  lastPreview=now;
  try{
    const c=frameCrop(),d=C.dimensions(c,720);
    if(preview.width!==d.width)preview.width=d.width;
    if(preview.height!==d.height)preview.height=d.height;
    render(video,video.videoWidth,video.videoHeight,preview,c,isMirrored(),recentPoints(),currentBeauty(),state.lipColor,state.blushColor);
    preview.classList.remove('hidden');
  }catch(e){preview.classList.add('hidden');console.warn('Preview render',e)}
}
requestAnimationFrame(renderPreview);

// SHUTTER: crop matches the visible frame, then apply beauty at export size.
// Do not use the overlay, UI, grid or preview canvas as the saved image.
let photoBlob=null,photoURL=null;
function canvasBlob(canvas,quality=.94){return new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error('Image encoding failed')),'image/jpeg',quality))}
async function countdown(seconds){
  if(!seconds)return;
  const box=$('countdown');box.classList.remove('hidden');
  try{const end=performance.now()+seconds*1000;while(performance.now()<end){if(document.hidden||!hasFrame())throw new Error('Countdown cancelled: camera not available');box.textContent=Math.ceil((end-performance.now())/1000);await sleep(100)}}finally{box.classList.add('hidden')}
}
async function takePhoto(){
  if(!readyForCapture())return;
  state.captureBusy=true;refreshShutter();status('Preparing photo…');
  try{
    await countdown(Number($('timer').value));
    if(!hasFrame()||document.hidden)throw new Error('Camera is not ready');
    const sw=video.videoWidth,sh=video.videoHeight,source=document.createElement('canvas');
    source.width=sw;source.height=sh;source.getContext('2d').drawImage(video,0,0);
    const c=C.crop(sw,sh,actualRatio(),state.digitalZoom),d=C.dimensions(c,2560),mirror=isMirrored(),beauty={...currentBeauty()},lip=state.lipColor,blush=state.blushColor;
    let points=null;
    if(C.faceBeauty(beauty)){
      // Existing inference can finish; new live jobs are blocked by captureBusy.
      const deadline=performance.now()+10000;
      while(detectBusy&&performance.now()<deadline)await sleep(50);
      if(!detectBusy&&state.modelState!=='error'){
        try{detectBusy=true;points=await infer(source,sw,sh,c)}catch(e){console.warn('Capture tracking',e)}finally{detectBusy=false}
      }
    }
    const output=document.createElement('canvas');output.width=d.width;output.height=d.height;
    render(source,sw,sh,output,c,mirror,points,beauty,lip,blush);
    photoBlob=await canvasBlob(output);
    if(photoURL)URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(photoBlob);
    $('comparisonCaptured').src=photoURL;
    $('compareReferenceWrap').classList.toggle('hidden',!state.referenceURL);
    $('comparison').classList.toggle('single',!state.referenceURL);
    if(state.referenceURL)$('comparisonReference').src=state.referenceURL;
    else $('comparisonReference').removeAttribute('src');
    $('captureDetails').textContent=d.width+' × '+d.height+' px · JPEG'+(C.faceBeauty(beauty)&&!points?' · No face tracked; face-local effects skipped':'');
    $('comparisonModal').classList.remove('hidden');status('Photo ready');
    source.width=source.height=1;output.width=output.height=1;
  }catch(e){console.warn(e);status(e.message||'Photo capture failed')}
  finally{state.captureBusy=false;refreshShutter()}
}
$('capture').onclick=takePhoto;
function download(blob,name){const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
$('downloadPhoto').onclick=()=>{if(photoBlob)download(photoBlob,'GhostFrame-'+Date.now()+'.jpg')};
$('sharePhoto').onclick=async()=>{
  if(!photoBlob)return;
  const file=new File([photoBlob],'GhostFrame-'+Date.now()+'.jpg',{type:'image/jpeg'});
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return}}catch(e){if(e.name==='AbortError')return}
  download(photoBlob,file.name);
};
$('closeComparison').onclick=()=>$('comparisonModal').classList.add('hidden');

// LIBRARY UI: IndexedDB records, folder management, search, sort and backup.
let library={refs:[],folders:[]},thumbURLs=[],libraryBusy=false;
const libraryStatus=message=>$('libraryStatus').textContent=message;
function selectedFolder(){const v=$('folderFilter').value;return v&&v!=='all'&&v!=='unfiled'?v:null}
function button(text,fn){const b=document.createElement('button');b.textContent=text;b.onclick=fn;return b}
function fillFolders(){
  const select=$('folderFilter'),old=select.value;select.replaceChildren(new Option('All references','all'),new Option('Unfiled','unfiled'));
  library.folders.slice().sort((a,b)=>a.name.localeCompare(b.name)).forEach(f=>select.add(new Option(f.name,f.id)));
  select.value=[...select.options].some(o=>o.value===old)?old:'all';
  $('renameFolder').disabled=$('deleteFolder').disabled=!selectedFolder();
}
function releaseThumbs(){thumbURLs.forEach(URL.revokeObjectURL);thumbURLs=[]}
async function refreshLibrary(){
  library=await L.list();fillFolders();renderLibrary();
}
function renderLibrary(){
  releaseThumbs();const grid=$('savedGrid');grid.replaceChildren();const filter=$('folderFilter').value||'all',search=$('searchReferences').value.trim().toLowerCase();
  let entries=library.refs.filter(r=>(filter==='all'||(filter==='unfiled'?!r.folderId:r.folderId===filter))&&r.name.toLowerCase().includes(search));
  const sort=$('sortReferences').value;
  entries.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='oldest'?a.created-b.created:sort==='used'?(b.used||0)-(a.used||0)||b.created-a.created:b.created-a.created);
  $('libraryCount').textContent=library.refs.length+' reference'+(library.refs.length===1?'':'s')+' · '+library.folders.length+' folder'+(library.folders.length===1?'':'s');
  $('renameFolder').disabled=$('deleteFolder').disabled=!selectedFolder();
  if(!entries.length){const p=document.createElement('p');p.className='hint';p.textContent='No references here yet.';grid.append(p);return}
  for(const item of entries){
    const card=document.createElement('article');card.className='saved-item';
    const img=document.createElement('img');img.loading='lazy';img.decoding='async';img.alt=item.name;const url=URL.createObjectURL(item.blob);thumbURLs.push(url);img.src=url;
    const info=document.createElement('div');info.className='item-info';const title=document.createElement('strong');title.textContent=item.name;
    const actions=document.createElement('div');actions.className='button-row';
    actions.append(button('Use',async()=>{await loadReference(item.blob,item.name,item.id);$('savedModal').classList.add('hidden');releaseThumbs();L.updateRef(item.id,{used:Date.now()}).catch(e=>status(e.message))}),
      button('Rename',()=>{const name=prompt('Reference name',item.name);if(name?.trim())libraryAction(()=>L.updateRef(item.id,{name:name.trim().slice(0,100)}),'Reference renamed')}),
      button('Delete',()=>{if(confirm('Delete "'+item.name+'"?'))libraryAction(()=>L.removeRef(item.id),'Reference deleted')}));
    const move=document.createElement('select');move.setAttribute('aria-label','Folder for '+item.name);move.add(new Option('Unfiled',''));
    for(const f of library.folders)move.add(new Option(f.name,f.id));
    move.value=item.folderId||'';move.onchange=()=>libraryAction(()=>L.updateRef(item.id,{folderId:move.value||null}),'Reference moved');
    info.append(title,actions,move);card.append(img,info);grid.append(card);
  }
}
async function libraryAction(action,message){
  if(libraryBusy)return;libraryBusy=true;libraryStatus('Working…');
  try{await action();await refreshLibrary();libraryStatus(message)}catch(e){console.warn('Library',e);libraryStatus('Could not complete: '+(e.message||'Storage unavailable'))}finally{libraryBusy=false}
}
$('savedButton').onclick=async()=>{$('savedModal').classList.remove('hidden');await libraryAction(()=>Promise.resolve(),'')};
$('closeSaved').onclick=()=>{$('savedModal').classList.add('hidden');releaseThumbs()};
$('folderFilter').onchange=renderLibrary;$('sortReferences').onchange=renderLibrary;$('searchReferences').oninput=renderLibrary;
$('newFolder').onclick=()=>{const name=prompt('New folder name');if(name?.trim())libraryAction(async()=>{const f=await L.addFolder(name);await refreshLibrary();$('folderFilter').value=f.id},'Folder created')};
$('renameFolder').onclick=()=>{const id=selectedFolder(),f=library.folders.find(f=>f.id===id);if(!f)return;const name=prompt('Rename folder',f.name);if(name?.trim())libraryAction(()=>L.renameFolder(id,name),'Folder renamed')};
$('deleteFolder').onclick=()=>{const id=selectedFolder();if(id&&confirm('Delete this folder? Its references will move to Unfiled.'))libraryAction(()=>L.removeFolder(id),'Folder deleted; photos kept')};
$('saveCurrentReference').onclick=()=>{
  if(!state.reference){libraryStatus('Choose a reference first.');return}
  if(state.referenceId&&library.refs.some(r=>r.id===state.referenceId)){libraryStatus('This reference is already saved.');return}
  const name=prompt('Reference name',state.referenceName||'Reference');if(name===null)return;
  libraryAction(async()=>{
    const img=state.reference,c=document.createElement('canvas'),d=C.dimensions({width:img.naturalWidth,height:img.naturalHeight},1800);
    c.width=d.width;c.height=d.height;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,d.width,d.height);ctx.drawImage(img,0,0,d.width,d.height);
    const item=await L.addRef(await canvasBlob(c,.88),name,selectedFolder());state.referenceId=item.id;c.width=c.height=1;
  },'Reference saved');
};
$('exportLibrary').onclick=()=>libraryAction(async()=>download(await L.exportBackup(),'GhostFrame-references-'+Date.now()+'.json'),'Backup downloaded');
$('importLibrary').onclick=()=>$('backupPicker').click();
$('backupPicker').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file&&confirm('Import backup? Existing references stay. Imported images are added as new references.'))libraryAction(async()=>{const count=await L.importBackup(file);status(count+' reference(s) imported')},'Backup imported')};

// Initialize without automatically prompting for camera permission.
loadSettings();setAspect(state.ratio);syncBeauty();syncMirror();refreshShutter();scheduleTracking();
if('serviceWorker' in navigator&&window.isSecureContext)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('Offline setup:',e)));
