/* IndexedDB keeps image blobs out of localStorage's small text quota.
   The legacy ghostframeReferences key is read once, never deleted. */
(function (root) {
  'use strict';
  const DB_NAME='GhostFrameLibrary', VERSION=1;
  const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  let dbPromise;
  function db(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open(DB_NAME,VERSION);
      req.onupgradeneeded=()=>{
        const d=req.result;
        if(!d.objectStoreNames.contains('refs'))d.createObjectStore('refs',{keyPath:'id'});
        if(!d.objectStoreNames.contains('folders'))d.createObjectStore('folders',{keyPath:'id'});
        if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta',{keyPath:'id'});
      };
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error('Close other GhostFrame tabs and try again.'));
    }).catch(e=>{dbPromise=null;throw e});
    return dbPromise;
  }
  async function read(store,key){
    const d=await db();return new Promise((res,rej)=>{
      const req=key===undefined?d.transaction(store).objectStore(store).getAll():d.transaction(store).objectStore(store).get(key);
      req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);
    });
  }
  async function write(stores,fn){
    const d=await db();return new Promise((res,rej)=>{
      const tx=d.transaction(stores,'readwrite');
      tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||new Error('Storage change cancelled'));
      try{fn(tx)}catch(e){tx.abort();rej(e)}
    });
  }
  function dataURLToBlob(data){
    const m=/^data:(image\/(?:jpeg|png|webp|gif|avif));base64,([\s\S]+)$/i.exec(data);
    if(!m)throw new Error('Invalid image data');
    const bytes=atob(m[2]);const array=new Uint8Array(bytes.length);
    for(let i=0;i<bytes.length;i++)array[i]=bytes.charCodeAt(i);
    return new Blob([array],{type:m[1]});
  }
  function toDataURL(blob){return new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=()=>rej(f.error);f.readAsDataURL(blob)})}
  async function migrate(){
    if(await read('meta','legacyMigrated'))return;
    let old=[];
    try{old=JSON.parse(localStorage.getItem('ghostframeReferences')||'[]')}catch{}
    if(!Array.isArray(old))old=[];
    const refs=[];
    old.forEach((item,i)=>{
      try{const time=Number(item.id)||Date.now();refs.push({id:'legacy-'+String(item.id)+'-'+i,name:'Reference '+(i+1),folderId:null,created:time,used:0,blob:dataURLToBlob(item.image)})}catch{}
    });
    await write(['refs','meta'],tx=>{for(const item of refs)tx.objectStore('refs').put(item);tx.objectStore('meta').put({id:'legacyMigrated',at:Date.now()})});
  }
  async function list(){await migrate();return {refs:await read('refs'),folders:await read('folders')}}
  async function addRef(blob,name,folderId){
    if(!(blob instanceof Blob)||!blob.size)throw new Error('No image to save');
    const ref={id:uid(),name:name.trim().slice(0,100)||'Untitled reference',folderId:folderId||null,created:Date.now(),used:0,blob};
    await write(['refs'],tx=>tx.objectStore('refs').add(ref));return ref;
  }
  async function updateRef(id,changes){
    const old=await read('refs',id);if(!old)throw new Error('Reference no longer exists');
    await write(['refs'],tx=>tx.objectStore('refs').put({...old,...changes,id}));
  }
  async function removeRef(id){await write(['refs'],tx=>tx.objectStore('refs').delete(id))}
  async function addFolder(name){
    name=name.trim().slice(0,80);if(!name)throw new Error('Enter a folder name');
    const all=await read('folders');if(all.some(f=>f.name.toLowerCase()===name.toLowerCase()))throw new Error('Folder already exists');
    const f={id:uid(),name};await write(['folders'],tx=>tx.objectStore('folders').add(f));return f;
  }
  async function renameFolder(id,name){
    name=name.trim().slice(0,80);if(!name)throw new Error('Enter a folder name');
    const all=await read('folders');
    if(all.some(f=>f.id!==id&&f.name.toLowerCase()===name.toLowerCase()))throw new Error('Folder already exists');
    if(!all.some(f=>f.id===id))throw new Error('Folder not found');
    await write(['folders'],tx=>tx.objectStore('folders').put({id,name}));
  }
  async function removeFolder(id){
    const refs=await read('refs');
    await write(['refs','folders'],tx=>{for(const ref of refs)if(ref.folderId===id)tx.objectStore('refs').put({...ref,folderId:null});tx.objectStore('folders').delete(id)});
  }
  async function exportBackup(){
    const {refs,folders}=await list();
    const entries=[];for(const {blob,...meta} of refs)entries.push({...meta,image:await toDataURL(blob)});
    return new Blob([JSON.stringify({format:'ghostframe-backup',version:1,folders,refs:entries})],{type:'application/json'});
  }
  async function importBackup(file){
    if(file.size>100*1024*1024)throw new Error('Backup is larger than 100 MB');
    const data=JSON.parse(await file.text());
    if(data.format!=='ghostframe-backup'||data.version!==1||!Array.isArray(data.refs)||!Array.isArray(data.folders)||data.refs.length>2000)throw new Error('Not a supported GhostFrame backup');
    const existing=await list(), byName=new Map(existing.folders.map(f=>[f.name.toLowerCase(),f.id])), remap=new Map(), folders=[];
    for(const item of data.folders){
      if(typeof item.id!=='string'||typeof item.name!=='string'||!item.name.trim())throw new Error('Invalid folder in backup');
      const name=item.name.trim().slice(0,80),key=name.toLowerCase();
      let id=byName.get(key);if(!id){id=uid();folders.push({id,name});byName.set(key,id)}remap.set(item.id,id);
    }
    const refs=data.refs.map(item=>{
      if(typeof item.image!=='string'||typeof item.name!=='string')throw new Error('Invalid reference in backup');
      const blob=dataURLToBlob(item.image);if(!blob.size||blob.size>25*1024*1024)throw new Error('Invalid reference size');
      return {id:uid(),name:item.name.slice(0,100)||'Reference',folderId:remap.get(item.folderId)||null,created:Number(item.created)||Date.now(),used:Number(item.used)||0,blob};
    });
    await write(['refs','folders'],tx=>{for(const f of folders)tx.objectStore('folders').add(f);for(const r of refs)tx.objectStore('refs').add(r)});
    return refs.length;
  }
  root.GhostLibrary={list,addRef,updateRef,removeRef,addFolder,renameFolder,removeFolder,exportBackup,importBackup};
})(window);
